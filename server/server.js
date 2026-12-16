
const express = require('express');
const path = require('path');
const crypto = require('crypto');
const { Readable } = require('stream');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const { v2: cloudinary } = require('cloudinary');
const { rateLimit } = require('express-rate-limit');
const helmet = require('helmet');
const cors = require('cors');
const db = require('../config/database');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const frontendOrigin = (
    process.env.FRONTEND_URL || 'http://localhost:3000'
).replace(/\/+$/, '');
const jwtSecret = process.env.JWT_SECRET;
const publicDirectory = path.resolve(__dirname, '..', 'public');
const cloudinaryConfigured = Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
    process.env.CLOUDINARY_API_KEY &&
    process.env.CLOUDINARY_API_SECRET
);
const imageMimeTypes = {
    'image/jpeg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp'
};
const videoMimeTypes = {
    'video/mp4': '.mp4',
    'video/webm': '.webm'
};
const maximumImageSize = 5 * 1024 * 1024;
const maximumVideoSize = 50 * 1024 * 1024;

if (cloudinaryConfigured) {
    cloudinary.config({
        cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
        api_key: process.env.CLOUDINARY_API_KEY,
        api_secret: process.env.CLOUDINARY_API_SECRET,
        secure: true
    });
}

if (!jwtSecret || Buffer.byteLength(jwtSecret, 'utf8') < 32) {
    throw new Error(
        'JWT_SECRET must be set to a random value of at least 32 bytes in server/.env.'
    );
}

// The default in-memory store is intended for a single server instance.
const loginRateLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    skip: () => process.env.NODE_ENV === 'development',
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        success: false,
        message: 'Too many login attempts. Please try again in 15 minutes.'
    }
});

const registrationRateLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    max: 5,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        success: false,
        message: 'Too many account creation attempts. Please try again in an hour.'
    }
});

const imageStorage = multer.memoryStorage();

function filterImageFile(req, file, callback) {
    if (!imageMimeTypes[file.mimetype]) {
        const error = new Error('Please upload JPG, PNG, or WebP images only.');
        error.code = 'UNSUPPORTED_IMAGE_TYPE';
        return callback(error);
    }

    callback(null, true);
}

function filterListingMediaFile(req, file, callback) {
    const isImage = file.fieldname === 'images' && imageMimeTypes[file.mimetype];
    const isVideo = file.fieldname === 'video' && videoMimeTypes[file.mimetype];

    if (!isImage && !isVideo) {
        const error = new Error(
            'Use JPG, PNG, or WebP photos and MP4 or WebM videos.'
        );
        error.code = 'UNSUPPORTED_MEDIA_TYPE';
        return callback(error);
    }

    callback(null, true);
}

const listingMediaStorage = {
    _handleFile(req, file, callback) {
        const fileLimit = file.fieldname === 'video'
            ? maximumVideoSize
            : maximumImageSize;
        const chunks = [];
        let size = 0;
        let failed = false;

        file.stream.on('data', chunk => {
            size += chunk.length;
            if (size > fileLimit) {
                if (!failed) {
                    failed = true;
                    chunks.length = 0;
                    callback(new multer.MulterError('LIMIT_FILE_SIZE', file.fieldname));
                }
                return;
            }

            if (!failed) {
                chunks.push(chunk);
            }
        });

        file.stream.once('error', error => {
            if (!failed) {
                failed = true;
                callback(error);
            }
        });

        file.stream.once('end', () => {
            if (!failed) {
                callback(null, {
                    buffer: Buffer.concat(chunks, size),
                    size
                });
            }
        });
    },
    _removeFile(req, file, callback) {
        delete file.buffer;
        callback(null);
    }
};

const listingMediaUpload = multer({
    storage: listingMediaStorage,
    limits: {
        files: 6,
        fileSize: maximumVideoSize
    },
    fileFilter: filterListingMediaFile
}).fields([
    { name: 'images', maxCount: 5 },
    { name: 'video', maxCount: 1 }
]);

const profileImageUpload = multer({
    storage: imageStorage,
    limits: {
        files: 1,
        fileSize: 5 * 1024 * 1024
    },
    fileFilter: filterImageFile
});

app.disable('x-powered-by');
app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            baseUri: ["'self'"],
            connectSrc: ["'self'"],
            fontSrc: ["'self'", 'https://fonts.gstatic.com'],
            formAction: ["'self'"],
            frameAncestors: ["'none'"],
            imgSrc: ["'self'", 'data:', 'https:'],
            mediaSrc: ["'self'", 'https://res.cloudinary.com'],
            objectSrc: ["'none'"],
            scriptSrc: ["'self'"],
            styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
            upgradeInsecureRequests: process.env.NODE_ENV === 'production' ? [] : null
        }
    }
}));
app.use(cors({
    origin: frontendOrigin
}));
app.use(express.json({ limit: '32kb' }));
app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
});
app.use('/uploads', (req, res, next) => {
    res.set('Cross-Origin-Resource-Policy', 'cross-origin');
    next();
});
app.use(express.static(publicDirectory));

function cloudinaryConfigurationError() {
    return new Error(
        'Image storage is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.'
    );
}

function uploadToCloudinary(file, folder, resourceType) {
    if (!cloudinaryConfigured) {
        return Promise.reject(cloudinaryConfigurationError());
    }
    if (!file || !Buffer.isBuffer(file.buffer)) {
        return Promise.reject(new Error('The uploaded media data is unavailable.'));
    }

    return new Promise((resolve, reject) => {
        const uploadStream = cloudinary.uploader.upload_stream({
            folder,
            public_id: crypto.randomBytes(16).toString('hex'),
            resource_type: resourceType
        }, (error, result) => {
            if (error) {
                reject(error);
            } else if (!result || !result.secure_url || !result.public_id) {
                reject(new Error('Cloudinary returned an incomplete upload result.'));
            } else {
                resolve({
                    url: result.secure_url,
                    publicId: result.public_id,
                    resourceType
                });
            }
        });

        const source = Readable.from([file.buffer]);
        source.once('error', reject);
        uploadStream.once('error', reject);
        source.pipe(uploadStream);
    });
}

async function deleteCloudinaryAssets(assets) {
    await Promise.all(assets.map(async asset => {
        if (!asset || !asset.publicId) {
            return;
        }

        try {
            const result = await cloudinary.uploader.destroy(asset.publicId, {
                resource_type: asset.resourceType || 'image'
            });
            if (result.result !== 'ok' && result.result !== 'not found') {
                console.error('Cloudinary did not delete media:', result);
            }
        } catch (error) {
            console.error('Unable to delete media from Cloudinary:', error);
        }
    }));
}

function getCloudinaryAsset(mediaUrl) {
    if (typeof mediaUrl !== 'string') {
        return null;
    }

    const match = mediaUrl.match(
        /^https:\/\/res\.cloudinary\.com\/[^/]+\/(image|video)\/upload\/(?:v\d+\/)?(.+)$/i
    );
    if (!match) {
        return null;
    }

    const resourceType = match[1].toLowerCase();
    const extensionPattern = resourceType === 'video'
        ? /\.(?:mp4|webm|mov|m4v|avi|mkv)$/i
        : /\.(?:jpg|jpeg|png|webp)$/i;
    const publicId = match[2].replace(extensionPattern, '');

    try {
        return {
            publicId: decodeURIComponent(publicId),
            resourceType
        };
    } catch (error) {
        return { publicId, resourceType };
    }
}

function handleListingMediaUpload(req, res, next) {
    listingMediaUpload(req, res, error => {
        if (!error) {
            const files = Object.values(req.files || {}).flat();
            if (!cloudinaryConfigured && files.length > 0) {
                return res.status(503).json({
                    success: false,
                    message: cloudinaryConfigurationError().message
                });
            }

            return next();
        }

        if (error instanceof multer.MulterError) {
            const message = error.code === 'LIMIT_FILE_SIZE'
                ? error.field === 'video'
                    ? 'The listing video must be 50 MB or smaller.'
                    : 'Each chicken image must be 5 MB or smaller.'
                : error.code === 'LIMIT_FILE_COUNT' || error.code === 'LIMIT_UNEXPECTED_FILE'
                    ? 'You can upload up to 5 photos and 1 video per listing.'
                    : error.message;

            return res.status(400).json({ message });
        }

        if (error.code === 'UNSUPPORTED_MEDIA_TYPE') {
            return res.status(400).json({ message: error.message });
        }

        console.error('Listing image upload error:', error);
        return res.status(500).json({ message: 'Unable to upload listing media.' });
    });
}

function handleProfileImageUpload(req, res, next) {
    profileImageUpload.single('profileImage')(req, res, async error => {
        if (!error) {
            if (!cloudinaryConfigured && req.file) {
                return res.status(503).json({
                    success: false,
                    message: cloudinaryConfigurationError().message
                });
            }

            return next();
        }

        if (error instanceof multer.MulterError || error.code === 'UNSUPPORTED_IMAGE_TYPE') {
            const message = error.code === 'LIMIT_FILE_SIZE'
                ? 'Your profile photo must be 5 MB or smaller.'
                : error.message;

            return res.status(400).json({ message });
        }

        console.error('Profile image upload error:', error);
        return res.status(500).json({ message: 'Unable to upload your profile photo.' });
    });
}

function getListingImages(imageValue) {
    if (Array.isArray(imageValue)) {
        return imageValue.filter(image => typeof image === 'string' && image.trim());
    }

    if (typeof imageValue !== 'string' || !imageValue.trim()) {
        return [];
    }

    try {
        const parsedImages = JSON.parse(imageValue);
        if (Array.isArray(parsedImages)) {
            return parsedImages.filter(image => typeof image === 'string' && image.trim());
        }
    } catch (error) {
        // Existing listings store a single image path rather than a JSON array.
    }

    return [imageValue];
}

function normalizeListingImages(listing) {
    const images = getListingImages(listing.image);
    return {
        ...listing,
        image: images[0] || null,
        images
    };
}

async function ensureImageStorageSchema() {
    const [userRoleColumns] = await db.query(
        "SHOW COLUMNS FROM users LIKE 'role'"
    );

    if (userRoleColumns.length === 0) {
        await db.query(
            "ALTER TABLE users ADD COLUMN role VARCHAR(16) NOT NULL DEFAULT 'user'"
        );
    }

    const [userStatusColumns] = await db.query(
        "SHOW COLUMNS FROM users LIKE 'status'"
    );

    if (userStatusColumns.length === 0) {
        await db.query(
            "ALTER TABLE users ADD COLUMN status VARCHAR(16) NOT NULL DEFAULT 'active'"
        );
    }

    const [profileColumns] = await db.query(
        "SHOW COLUMNS FROM users LIKE 'profile_image'"
    );

    if (profileColumns.length === 0) {
        await db.query(
            'ALTER TABLE users ADD COLUMN profile_image VARCHAR(255) NULL'
        );
    }

    const [listingImageColumns] = await db.query(
        "SHOW COLUMNS FROM listings LIKE 'image'"
    );

    if (listingImageColumns.length === 0) {
        await db.query(
            'ALTER TABLE listings ADD COLUMN image TEXT NULL'
        );
    } else if (!/text/i.test(listingImageColumns[0].Type)) {
        await db.query(
            'ALTER TABLE listings MODIFY image TEXT NULL'
        );
    }

    const [listingVideoColumns] = await db.query(
        "SHOW COLUMNS FROM listings LIKE 'video_url'"
    );

    if (listingVideoColumns.length === 0) {
        await db.query(
            'ALTER TABLE listings ADD COLUMN video_url TEXT NULL'
        );
    }

    const [listingVisibilityColumns] = await db.query(
        "SHOW COLUMNS FROM listings LIKE 'is_hidden'"
    );

    if (listingVisibilityColumns.length === 0) {
        await db.query(
            'ALTER TABLE listings ADD COLUMN is_hidden TINYINT(1) NOT NULL DEFAULT 0'
        );
    }
}

const imageStorageSchemaReady = ensureImageStorageSchema();
imageStorageSchemaReady.catch(error => {
    console.error('Unable to prepare image storage:', error);
});

// Test database connection
app.get('/api/status', async (req, res) => {
    try {
        await db.query('SELECT 1');

        res.json({
            success: true,
            message: 'ChickConnect backend and database connected!'
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Database connection failed.'
        });
    }
});

function readAdminListOptions(req, res) {
    const page = req.query.page === undefined ? 1 : Number(req.query.page);
    const search = req.query.q === undefined ? '' : req.query.q;

    if (
        !Number.isSafeInteger(page) ||
        page < 1 ||
        page > 100000 ||
        typeof search !== 'string' ||
        search.trim().length > 100
    ) {
        res.status(400).json({
            success: false,
            message: 'Provide a valid page number and search query.'
        });
        return null;
    }

    const pageSize = 20;
    return {
        page,
        pageSize,
        offset: (page - 1) * pageSize,
        search: search.trim()
    };
}

app.get('/api/admin/overview', authenticateToken, requireAdmin, async (req, res) => {
    try {
        await imageStorageSchemaReady;
        const [userRows, listingRows, orderRows] = await Promise.all([
            db.query(
                `SELECT COUNT(*) AS totalUsers,
                        SUM(status = 'active') AS activeUsers,
                        SUM(status = 'suspended') AS suspendedUsers
                 FROM users`
            ),
            db.query(
                `SELECT COUNT(*) AS totalListings,
                        SUM(listings.status = 'available'
                            AND listings.is_hidden = 0
                            AND users.status = 'active') AS activeListings,
                        SUM(listings.is_hidden = 1) AS hiddenListings
                 FROM listings
                 JOIN users ON users.id = listings.user_id`
            ),
            db.query(
                `SELECT COUNT(*) AS totalOrders,
                        SUM(status = 'pending') AS pendingOrders,
                        SUM(status = 'completed') AS completedOrders,
                        COALESCE(SUM(CASE WHEN status = 'completed'
                            THEN total_amount ELSE 0 END), 0) AS completedRevenue
                 FROM orders`
            )
        ]);
        const users = userRows[0][0];
        const listings = listingRows[0][0];
        const orders = orderRows[0][0];

        res.json({
            success: true,
            overview: {
                totalUsers: Number(users.totalUsers) || 0,
                activeUsers: Number(users.activeUsers) || 0,
                suspendedUsers: Number(users.suspendedUsers) || 0,
                totalListings: Number(listings.totalListings) || 0,
                activeListings: Number(listings.activeListings) || 0,
                hiddenListings: Number(listings.hiddenListings) || 0,
                totalOrders: Number(orders.totalOrders) || 0,
                pendingOrders: Number(orders.pendingOrders) || 0,
                completedOrders: Number(orders.completedOrders) || 0,
                completedRevenue: Number(orders.completedRevenue) || 0
            }
        });
    } catch (error) {
        console.error('Admin overview error:', error);
        res.status(500).json({
            success: false,
            message: 'Unable to load the administrator overview.'
        });
    }
});

app.get('/api/admin/users', authenticateToken, requireAdmin, async (req, res) => {
    const options = readAdminListOptions(req, res);
    if (!options) return;

    try {
        const searchTerm = `%${options.search}%`;
        const whereClause = options.search
            ? 'WHERE full_name LIKE ? OR email LIKE ?'
            : '';
        const searchParams = options.search
            ? [searchTerm, searchTerm]
            : [];
        const [countRows, userRows] = await Promise.all([
            db.query(
                `SELECT COUNT(*) AS total FROM users ${whereClause}`,
                searchParams
            ),
            db.query(
                `SELECT id, full_name, email, role, status, created_at
                 FROM users ${whereClause}
                 ORDER BY created_at DESC
                 LIMIT ? OFFSET ?`,
                [...searchParams, options.pageSize, options.offset]
            )
        ]);

        res.json({
            success: true,
            users: userRows[0],
            page: options.page,
            pageSize: options.pageSize,
            total: Number(countRows[0][0].total) || 0
        });
    } catch (error) {
        console.error('Admin user list error:', error);
        res.status(500).json({
            success: false,
            message: 'Unable to retrieve user accounts.'
        });
    }
});

app.get('/api/admin/listings', authenticateToken, requireAdmin, async (req, res) => {
    const options = readAdminListOptions(req, res);
    if (!options) return;

    try {
        const searchTerm = `%${options.search}%`;
        const whereClause = options.search
            ? 'WHERE listings.title LIKE ? OR listings.chicken_type LIKE ? OR listings.location LIKE ? OR users.full_name LIKE ?'
            : '';
        const searchParams = options.search
            ? [searchTerm, searchTerm, searchTerm, searchTerm]
            : [];
        const [countRows, listingRows] = await Promise.all([
            db.query(
                `SELECT COUNT(*) AS total
                 FROM listings
                 JOIN users ON users.id = listings.user_id
                 ${whereClause}`,
                searchParams
            ),
            db.query(
                `SELECT listings.id, listings.title, listings.chicken_type,
                        listings.quantity, listings.price, listings.location,
                        listings.status, listings.is_hidden, listings.created_at,
                        users.full_name AS seller_name
                 FROM listings
                 JOIN users ON users.id = listings.user_id
                 ${whereClause}
                 ORDER BY listings.created_at DESC
                 LIMIT ? OFFSET ?`,
                [...searchParams, options.pageSize, options.offset]
            )
        ]);

        res.json({
            success: true,
            listings: listingRows[0],
            page: options.page,
            pageSize: options.pageSize,
            total: Number(countRows[0][0].total) || 0
        });
    } catch (error) {
        console.error('Admin listing list error:', error);
        res.status(500).json({
            success: false,
            message: 'Unable to retrieve chicken listings.'
        });
    }
});

app.get('/api/admin/orders', authenticateToken, requireAdmin, async (req, res) => {
    const options = readAdminListOptions(req, res);
    if (!options) return;

    try {
        const searchTerm = `%${options.search}%`;
        const whereClause = options.search
            ? 'WHERE CAST(orders.id AS CHAR) LIKE ? OR listings.title LIKE ? OR buyers.full_name LIKE ? OR sellers.full_name LIKE ?'
            : '';
        const searchParams = options.search
            ? [searchTerm, searchTerm, searchTerm, searchTerm]
            : [];
        const fromClause = `FROM orders
            JOIN listings ON listings.id = orders.listing_id
            JOIN users AS buyers ON buyers.id = orders.buyer_id
            JOIN users AS sellers ON sellers.id = orders.seller_id`;
        const [countRows, orderRows] = await Promise.all([
            db.query(
                `SELECT COUNT(*) AS total ${fromClause} ${whereClause}`,
                searchParams
            ),
            db.query(
                `SELECT orders.id, orders.listing_id, orders.quantity,
                        orders.total_amount, orders.status, orders.created_at,
                        listings.title AS listing_title,
                        buyers.full_name AS buyer_name,
                        sellers.full_name AS seller_name
                 ${fromClause} ${whereClause}
                 ORDER BY orders.created_at DESC
                 LIMIT ? OFFSET ?`,
                [...searchParams, options.pageSize, options.offset]
            )
        ]);

        res.json({
            success: true,
            orders: orderRows[0],
            page: options.page,
            pageSize: options.pageSize,
            total: Number(countRows[0][0].total) || 0
        });
    } catch (error) {
        console.error('Admin order list error:', error);
        res.status(500).json({
            success: false,
            message: 'Unable to retrieve orders.'
        });
    }
});

app.patch('/api/admin/users/:id/status', authenticateToken, requireAdmin, async (req, res) => {
    const userId = Number(req.params.id);
    const nextStatus = req.body && req.body.status;

    if (!Number.isInteger(userId) || userId <= 0) {
        return res.status(400).json({
            success: false,
            message: 'Invalid user ID.'
        });
    }

    if (!['active', 'suspended'].includes(nextStatus)) {
        return res.status(400).json({
            success: false,
            message: 'Choose active or suspended as the account status.'
        });
    }

    if (userId === Number(req.user.id)) {
        return res.status(409).json({
            success: false,
            message: 'You cannot change your own account status.'
        });
    }

    try {
        const [users] = await db.query(
            'SELECT id, role, status FROM users WHERE id = ?',
            [userId]
        );

        if (users.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'User account not found.'
            });
        }

        if (users[0].role === 'admin') {
            return res.status(409).json({
                success: false,
                message: 'Administrator accounts cannot be suspended here.'
            });
        }

        if (users[0].status !== nextStatus) {
            const [result] = await db.query(
                'UPDATE users SET status = ? WHERE id = ? AND role = ?',
                [nextStatus, userId, 'user']
            );
            if (result.affectedRows !== 1) {
                return res.status(409).json({
                    success: false,
                    message: 'The account changed before this update could be saved. Refresh and try again.'
                });
            }
        }

        res.json({
            success: true,
            message: nextStatus === 'suspended'
                ? 'Account suspended.'
                : 'Account reactivated.',
            userId,
            status: nextStatus
        });
    } catch (error) {
        console.error('Admin user status error:', error);
        res.status(500).json({
            success: false,
            message: 'Unable to update the user account.'
        });
    }
});

app.patch('/api/admin/listings/:id/visibility', authenticateToken, requireAdmin, async (req, res) => {
    const listingId = Number(req.params.id);
    const hidden = req.body && req.body.hidden;

    if (!Number.isInteger(listingId) || listingId <= 0) {
        return res.status(400).json({
            success: false,
            message: 'Invalid listing ID.'
        });
    }

    if (typeof hidden !== 'boolean') {
        return res.status(400).json({
            success: false,
            message: 'Choose whether the listing should be hidden.'
        });
    }

    try {
        const [result] = await db.query(
            'UPDATE listings SET is_hidden = ? WHERE id = ?',
            [hidden ? 1 : 0, listingId]
        );

        if (result.affectedRows === 0) {
            const [listings] = await db.query(
                'SELECT id FROM listings WHERE id = ?',
                [listingId]
            );
            if (listings.length === 0) {
                return res.status(404).json({
                    success: false,
                    message: 'Listing not found.'
                });
            }
        }

        res.json({
            success: true,
            message: hidden ? 'Listing hidden from the marketplace.' : 'Listing visibility restored.',
            listingId,
            hidden
        });
    } catch (error) {
        console.error('Admin listing visibility error:', error);
        res.status(500).json({
            success: false,
            message: 'Unable to update listing visibility.'
        });
    }
});

app.patch('/api/admin/orders/:id/status', authenticateToken, requireAdmin, async (req, res) => {
    const orderId = Number(req.params.id);
    const nextStatus = req.body && req.body.status;

    if (!Number.isInteger(orderId) || orderId <= 0) {
        return res.status(400).json({
            success: false,
            message: 'Invalid order ID.'
        });
    }

    if (!['accepted', 'cancelled', 'completed'].includes(nextStatus)) {
        return res.status(400).json({
            success: false,
            message: 'Choose a valid order status.'
        });
    }

    let connection;
    let transactionStarted = false;
    try {
        connection = await db.getConnection();
        await connection.beginTransaction();
        transactionStarted = true;

        const [orders] = await connection.query(
            `SELECT id, listing_id, quantity, status
             FROM orders
             WHERE id = ?
             FOR UPDATE`,
            [orderId]
        );

        if (orders.length === 0) {
            await connection.rollback();
            return res.status(404).json({
                success: false,
                message: 'Order not found.'
            });
        }

        const order = orders[0];
        const currentStatus = String(order.status || 'pending');
        const canAcceptOrCancel =
            currentStatus === 'pending' &&
            ['accepted', 'cancelled'].includes(nextStatus);
        const canComplete =
            currentStatus === 'accepted' && nextStatus === 'completed';

        if (!canAcceptOrCancel && !canComplete) {
            await connection.rollback();
            return res.status(409).json({
                success: false,
                message: `An order cannot be changed from ${currentStatus} to ${nextStatus}.`
            });
        }

        if (nextStatus === 'cancelled') {
            const [listings] = await connection.query(
                'SELECT id FROM listings WHERE id = ? FOR UPDATE',
                [order.listing_id]
            );

            if (listings.length === 0) {
                await connection.rollback();
                return res.status(409).json({
                    success: false,
                    message: 'The listing no longer exists, so its reserved quantity cannot be restored.'
                });
            }

            await connection.query(
                `UPDATE listings
                 SET quantity = quantity + ?,
                     status = IF(status = 'sold', 'available', status)
                 WHERE id = ?`,
                [order.quantity, order.listing_id]
            );
        }

        const statusCondition = order.status == null
            ? 'status IS NULL'
            : 'status = ?';
        const expectedStatus = order.status == null ? [] : [order.status];
        const [result] = await connection.query(
            `UPDATE orders
             SET status = ?
             WHERE id = ? AND ${statusCondition}`,
            [nextStatus, orderId, ...expectedStatus]
        );

        if (result.affectedRows !== 1) {
            await connection.rollback();
            return res.status(409).json({
                success: false,
                message: 'The order changed before this update could be saved. Refresh and try again.'
            });
        }

        await connection.commit();
        transactionStarted = false;
        return res.json({
            success: true,
            message: `Order ${nextStatus} successfully.`,
            orderId,
            status: nextStatus
        });
    } catch (error) {
        if (connection && transactionStarted) {
            try {
                await connection.rollback();
            } catch (rollbackError) {
                console.error('Admin order rollback error:', rollbackError);
            }
        }
        console.error('Admin order status error:', error);
        return res.status(500).json({
            success: false,
            message: 'Unable to update the order.'
        });
    } finally {
        if (connection) {
            connection.release();
        }
    }
});
 

// USER REGISTRATION
app.post('/api/auth/register', registrationRateLimiter, async (req, res) => {
    try {
        const { full_name, email, phone, password, location } = req.body || {};

        if (
            typeof full_name !== 'string' ||
            typeof email !== 'string' ||
            typeof phone !== 'string' ||
            typeof password !== 'string' ||
            !full_name.trim() ||
            !email.trim() ||
            !phone.trim()
        ) {
            return res.status(400).json({
                success: false,
                message: 'Please fill in all required fields.'
            });
        }

        const normalizedEmail = email.trim().toLowerCase();
        const fullName = full_name.trim();
        const phoneNumber = phone.trim();
        if (
            fullName.length > 120 ||
            normalizedEmail.length > 254 ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) ||
            phoneNumber.length > 32 ||
            (location !== undefined &&
                location !== null &&
                (typeof location !== 'string' || location.trim().length > 120))
        ) {
            return res.status(400).json({
                success: false,
                message: 'Please provide valid account details.'
            });
        }

        if (password.length < 8) {
            return res.status(400).json({
                success: false,
                message: 'Password must contain at least 8 characters.'
            });
        }

        if (Buffer.byteLength(password, 'utf8') > 72) {
            return res.status(400).json({
                success: false,
                message: 'Password must be 72 bytes or shorter.'
            });
        }

        const [existingUser] = await db.query(
            'SELECT id FROM users WHERE email = ?',
            [normalizedEmail]
        );

        if (existingUser.length > 0) {
            return res.status(409).json({
                success: false,
                message: 'This email is already registered.'
            });
        }

        const hashedPassword = await bcrypt.hash(password, 12);

        const [result] = await db.query(
            `INSERT INTO users
            (full_name, email, phone, password_hash, location)
            VALUES (?, ?, ?, ?, ?)`,
            [
                fullName,
                normalizedEmail,
                phoneNumber,
                hashedPassword,
                typeof location === 'string' && location.trim()
                    ? location.trim()
                    : null
            ]
        );

        res.status(201).json({
            success: true,
            message: 'Your ChickConnect account was created successfully!',
            userId: result.insertId
        });

    } catch (error) {
        console.error('Registration error:', error);

        res.status(500).json({
            success: false,
            message: 'Unable to register. Please try again.'
        });
    }
});

// USER LOGIN
app.post('/api/auth/login', loginRateLimiter, async (req, res) => {
    try {
        await imageStorageSchemaReady;

        const { email, password } = req.body || {};

        if (
            typeof email !== 'string' ||
            typeof password !== 'string' ||
            !email.trim() ||
            !password ||
            email.trim().length > 254 ||
            Buffer.byteLength(password, 'utf8') > 72
        ) {
            return res.status(400).json({
                success: false,
                message: 'Please provide a valid email and password.'
            });
        }

        const normalizedEmail = email.trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
            return res.status(400).json({
                success: false,
                message: 'Please provide a valid email and password.'
            });
        }

        const [users] = await db.query(
            'SELECT * FROM users WHERE email = ?',
            [normalizedEmail]
        );

        if (users.length === 0) {
            return res.status(401).json({
                success: false,
                message: 'Invalid email or password.'
            });
        }

        const user = users[0];

        const passwordMatch = await bcrypt.compare(
            password,
            user.password_hash
        );

        if (!passwordMatch) {
            return res.status(401).json({
                success: false,
                message: 'Invalid email or password.'
            });
        }

        if (user.status !== 'active') {
            return res.status(403).json({
                success: false,
                message: 'This account is suspended. Please contact support.'
            });
        }

        const token = jwt.sign(
            { id: user.id },
            jwtSecret,
            { algorithm: 'HS256', expiresIn: '1d' }
        );

        res.json({
            success: true,
            message: 'Login successful!',
            token,
            user: {
                id: user.id,
                full_name: user.full_name,
                email: user.email,
                phone: user.phone,
                location: user.location,
                profile_image: user.profile_image,
                role: user.role,
                status: user.status
            }
        });

    } catch (error) {
        console.error('Login error:', error);

        res.status(500).json({
            success: false,
            message: 'Unable to log in. Please try again.'
        });
    }
});


// AUTHENTICATION MIDDLEWARE
async function authenticateToken(req, res, next) {
    const authHeader = req.headers.authorization || '';
    const bearerMatch = /^Bearer\s+(\S+)$/i.exec(authHeader);
    if (!bearerMatch) {
        return res.status(401).json({
            message: 'Please login first.'
        });
    }

    try {
        const tokenUser = jwt.verify(
            bearerMatch[1],
            jwtSecret,
            { algorithms: ['HS256'] }
        );

        await imageStorageSchemaReady;
        const [users] = await db.query(
            'SELECT id, role, status FROM users WHERE id = ?',
            [tokenUser.id]
        );

        if (users.length === 0) {
            return res.status(401).json({
                success: false,
                message: 'User account not found. Please sign in again.'
            });
        }

        if (users[0].status !== 'active') {
            return res.status(403).json({
                success: false,
                message: 'This account is suspended. Please contact support.'
            });
        }

        req.user = {
            ...tokenUser,
            role: users[0].role,
            status: users[0].status
        };
        return next();
    } catch (error) {
        if (
            error.name === 'JsonWebTokenError' ||
            error.name === 'TokenExpiredError' ||
            error.name === 'NotBeforeError'
        ) {
            return res.status(403).json({
                success: false,
                message: 'Invalid or expired session.'
            });
        }

        console.error('Authentication lookup error:', error);
        return res.status(500).json({
            success: false,
            message: 'Unable to verify your account.'
        });
    }
}

function requireAdmin(req, res, next) {
    if (req.user.role !== 'admin') {
        return res.status(403).json({
            success: false,
            message: 'Administrator access is required.'
        });
    }

    return next();
}

app.get('/api/my-orders', authenticateToken, async (req, res) => {
    try {
        const [orders] = await db.query(
            `SELECT
                orders.id,
                orders.listing_id,
                orders.quantity,
                orders.unit_price,
                orders.total_amount,
                orders.status,
                orders.created_at,
                listings.title AS chicken_name,
                listings.chicken_type,
                users.full_name AS seller_name,
                users.phone AS seller_phone
             FROM orders
             JOIN listings ON orders.listing_id = listings.id
             JOIN users ON orders.seller_id = users.id
             WHERE orders.buyer_id = ?
             ORDER BY orders.created_at DESC`,
            [req.user.id]
        );

        res.json({
            success: true,
            orders: orders
        });

    } catch (error) {
        console.error('My orders error:', error);
        res.status(500).json({
            message: 'Unable to retrieve your orders.'
        });
    }
});

app.get('/api/seller/orders', authenticateToken, async (req, res) => {
    try {
        const [orders] = await db.query(
            `SELECT
                orders.id,
                orders.listing_id,
                orders.quantity,
                orders.unit_price,
                orders.total_amount,
                orders.status,
                orders.created_at,
                listings.title AS chicken_name,
                listings.chicken_type,
                users.full_name AS buyer_name,
                users.phone AS buyer_phone
             FROM orders
             JOIN listings ON orders.listing_id = listings.id
             JOIN users ON orders.buyer_id = users.id
             WHERE orders.seller_id = ?
             ORDER BY orders.created_at DESC`,
            [req.user.id]
        );

        res.json({ success: true, orders });
    } catch (error) {
        console.error('Seller orders error:', error);
        res.status(500).json({
            success: false,
            message: 'Unable to retrieve your incoming orders.'
        });
    }
});

app.get('/api/seller/analytics', authenticateToken, async (req, res) => {
    try {
        const [summaries] = await db.query(
            `SELECT
                (SELECT COALESCE(SUM(total_amount), 0)
                 FROM orders
                 WHERE seller_id = ? AND status = 'completed') AS completedRevenue,
                (SELECT COUNT(*)
                 FROM orders
                 WHERE seller_id = ? AND status = 'completed') AS completedOrders,
                (SELECT COUNT(*)
                 FROM orders
                 WHERE seller_id = ? AND status IN ('pending', 'accepted')) AS openOrders,
                (SELECT COUNT(*)
                 FROM listings
                 WHERE user_id = ? AND status = 'available') AS activeListings`,
            [req.user.id, req.user.id, req.user.id, req.user.id]
        );

        const [topListings] = await db.query(
            `SELECT
                listings.id,
                listings.title,
                listings.status,
                COUNT(CASE WHEN orders.status = 'completed' THEN orders.id END) AS completedOrders,
                COALESCE(SUM(
                    CASE WHEN orders.status = 'completed' THEN orders.total_amount ELSE 0 END
                ), 0) AS completedRevenue
             FROM listings
             LEFT JOIN orders
                ON orders.listing_id = listings.id
                AND orders.seller_id = ?
             WHERE listings.user_id = ?
             GROUP BY listings.id, listings.title, listings.status, listings.created_at
             ORDER BY completedRevenue DESC, listings.created_at DESC
             LIMIT 5`,
            [req.user.id, req.user.id]
        );

        res.json({
            success: true,
            summary: summaries[0],
            topListings
        });
    } catch (error) {
        console.error('Seller analytics error:', error);
        res.status(500).json({
            success: false,
            message: 'Unable to retrieve your seller analytics.'
        });
    }
});

app.patch('/api/seller/orders/:id/status', authenticateToken, async (req, res) => {
    const orderId = Number(req.params.id);
    const nextStatus = req.body && req.body.status;

    if (!Number.isInteger(orderId) || orderId <= 0) {
        return res.status(400).json({
            success: false,
            message: 'Invalid order ID.'
        });
    }

    if (!['accepted', 'cancelled', 'completed'].includes(nextStatus)) {
        return res.status(400).json({
            success: false,
            message: 'Choose a valid order status.'
        });
    }

    let connection;
    let transactionStarted = false;
    try {
        connection = await db.getConnection();
        await connection.beginTransaction();
        transactionStarted = true;

        const [orders] = await connection.query(
            `SELECT id, listing_id, seller_id, quantity, status
             FROM orders
             WHERE id = ?
             FOR UPDATE`,
            [orderId]
        );

        if (orders.length === 0) {
            await connection.rollback();
            return res.status(404).json({
                success: false,
                message: 'Order not found.'
            });
        }

        const order = orders[0];
        if (Number(order.seller_id) !== Number(req.user.id)) {
            await connection.rollback();
            return res.status(403).json({
                success: false,
                message: 'You can only manage orders for your listings.'
            });
        }

        const currentStatus = String(order.status || 'pending');
        const canAcceptOrCancel =
            currentStatus === 'pending' &&
            ['accepted', 'cancelled'].includes(nextStatus);
        const canComplete =
            currentStatus === 'accepted' && nextStatus === 'completed';

        if (!canAcceptOrCancel && !canComplete) {
            await connection.rollback();
            return res.status(409).json({
                success: false,
                message: `An order cannot be changed from ${currentStatus} to ${nextStatus}.`
            });
        }

        if (nextStatus === 'cancelled') {
            const [listings] = await connection.query(
                'SELECT id FROM listings WHERE id = ? FOR UPDATE',
                [order.listing_id]
            );

            if (listings.length === 0) {
                await connection.rollback();
                return res.status(409).json({
                    success: false,
                    message: 'The listing no longer exists, so its reserved quantity cannot be restored.'
                });
            }

            await connection.query(
                `UPDATE listings
                 SET quantity = quantity + ?,
                     status = IF(status = 'sold', 'available', status)
                 WHERE id = ?`,
                [order.quantity, order.listing_id]
            );
        }

        const statusCondition = order.status == null
            ? 'status IS NULL'
            : 'status = ?';
        const expectedStatus = order.status == null ? [] : [order.status];
        const [result] = await connection.query(
            `UPDATE orders
             SET status = ?
             WHERE id = ? AND seller_id = ? AND ${statusCondition}`,
            [nextStatus, orderId, req.user.id, ...expectedStatus]
        );

        if (result.affectedRows !== 1) {
            await connection.rollback();
            return res.status(409).json({
                success: false,
                message: 'The order changed before this update could be saved. Refresh and try again.'
            });
        }

        await connection.commit();
        transactionStarted = false;
        res.json({
            success: true,
            message: `Order ${nextStatus} successfully.`,
            orderId,
            status: nextStatus
        });
    } catch (error) {
        if (connection && transactionStarted) {
            try {
                await connection.rollback();
            } catch (rollbackError) {
                console.error('Seller order transaction rollback error:', rollbackError);
            }
        }

        console.error('Update seller order error:', error);
        res.status(500).json({
            success: false,
            message: 'Unable to update this order.'
        });
    } finally {
        if (connection) {
            connection.release();
        }
    }
});

// DELETE SELECTED ORDERS OWNED BY THE LOGGED-IN CUSTOMER
app.delete('/api/orders', authenticateToken, async (req, res) => {
    try {
        const ids = Array.isArray(req.body.ids)
            ? [...new Set(req.body.ids.map(Number).filter(id => Number.isInteger(id) && id > 0))]
            : [];

        if (ids.length === 0) {
            return res.status(400).json({
                success: false,
                message: 'Please select at least one order to delete.'
            });
        }

        const placeholders = ids.map(() => '?').join(', ');
        const [result] = await db.query(
            `DELETE FROM orders
             WHERE buyer_id = ?
             AND id IN (${placeholders})`,
            [req.user.id, ...ids]
        );

        res.json({
            success: true,
            deletedCount: result.affectedRows,
            message: `${result.affectedRows} order${result.affectedRows === 1 ? '' : 's'} deleted successfully.`
        });
    } catch (error) {
        console.error('Delete Orders Error:', error);
        res.status(500).json({
            success: false,
            message: 'Unable to delete selected orders.'
        });
    }
});

// CREATE A CHICKEN LISTING
app.post('/api/listings', authenticateToken, handleListingMediaUpload, async (req, res) => {
    const uploadedFiles = req.files || {};
    const uploadedImages = [];
    const uploadedAssets = [];

    try {
        await imageStorageSchemaReady;

        const {
            title,
            description,
            chicken_type,
            quantity,
            price,
            location
        } = req.body;

        // Validate required fields
        if (
            !title ||
            !chicken_type ||
            !quantity ||
            !price ||
            !location
        ) {
            return res.status(400).json({
                message: 'Please complete all required fields.'
            });
        }

        if (Number(quantity) <= 0 || Number(price) <= 0) {
            return res.status(400).json({
                message: 'Quantity and price must be greater than zero.'
            });
        }

        for (const file of uploadedFiles.images || []) {
            const uploadedImage = await uploadToCloudinary(
                file,
                'Poultry-farm',
                'image'
            );
            uploadedImages.push(uploadedImage);
            uploadedAssets.push(uploadedImage);
        }

        const videoFile = (uploadedFiles.video || [])[0];
        const uploadedVideo = videoFile
            ? await uploadToCloudinary(videoFile, 'Poultry-farm', 'video')
            : null;
        if (uploadedVideo) {
            uploadedAssets.push(uploadedVideo);
        }

        const images = uploadedImages.length
            ? uploadedImages.map(image => image.url)
            : getListingImages(req.body.image);
        const storedImages = images.length > 1
            ? JSON.stringify(images)
            : images[0] || null;

        // Save listing in MySQL
        const [result] = await db.query(
            `INSERT INTO listings
            (user_id, title, description, chicken_type,
             quantity, price, location, image, video_url, status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'available')`,
            [
                req.user.id,
                title,
                description || '',
                chicken_type,
                Number(quantity),
                Number(price),
                location,
                storedImages,
                uploadedVideo ? uploadedVideo.url : null
            ]
        );

        res.status(201).json({
            success: true,
            message: 'Your chicken listing was created successfully!',
            listingId: result.insertId
        });

    } catch (error) {
        await deleteCloudinaryAssets(uploadedAssets);
        console.error('Listing Error:', error);

        res.status(500).json({
            message: 'Unable to create your listing.'
        });
    }
});


// GET ALL AVAILABLE CHICKEN LISTINGS
app.get('/api/listings', authenticateToken, async (req, res) => {
    try {
        await imageStorageSchemaReady;

        const [listings] = await db.query(`
            SELECT
                listings.*,
                users.full_name AS seller_name,
                users.profile_image AS seller_profile_image
            FROM listings
            JOIN users ON listings.user_id = users.id
            WHERE listings.status = 'available'
                AND listings.is_hidden = 0
                AND users.status = 'active'
            ORDER BY listings.created_at DESC
        `);

        res.status(200).json({
            success: true,
            listings: listings.map(normalizeListingImages)
        });

    } catch (error) {
        console.error('Fetch Listings Error:', error);

        res.status(500).json({
            success: false,
            message: 'Unable to retrieve chicken listings.'
        });
    }
});



// GET LISTINGS CREATED BY THE LOGGED-IN USER
app.get('/api/my-listings', authenticateToken, async (req, res) => {
    try {
        await imageStorageSchemaReady;

        const [listings] = await db.query(
            `SELECT id, title, description, chicken_type,
                    quantity, price, location, image, video_url, status,
                    is_hidden, created_at
             FROM listings
             WHERE user_id = ?
             ORDER BY created_at DESC`,
            [req.user.id]
        );

        res.json({
            success: true,
            listings: listings.map(normalizeListingImages)
        });

    } catch (error) {
        console.error('My Listings Error:', error);

        res.status(500).json({
            success: false,
            message: 'Unable to load your listings.'
        });
    }
});

// DELETE A LISTING OWNED BY THE LOGGED-IN USER
app.delete('/api/listings/:id', authenticateToken, async (req, res) => {
    try {
        await imageStorageSchemaReady;

        const listingId = Number(req.params.id);

        if (!Number.isInteger(listingId) || listingId <= 0) {
            return res.status(400).json({ success: false, message: 'Invalid chicken listing ID.' });
        }

        const [listings] = await db.query(
            'SELECT image, video_url FROM listings WHERE id = ? AND user_id = ?',
            [listingId, req.user.id]
        );

        if (listings.length === 0) {
            return res.status(404).json({ success: false, message: 'Listing not found.' });
        }

        const [result] = await db.query(
            'DELETE FROM listings WHERE id = ? AND user_id = ?',
            [listingId, req.user.id]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({ success: false, message: 'Listing not found.' });
        }

        const assets = getListingImages(listings[0].image)
            .map(getCloudinaryAsset)
            .filter(Boolean);
        const videoAsset = getCloudinaryAsset(listings[0].video_url);
        if (videoAsset) {
            assets.push(videoAsset);
        }
        await deleteCloudinaryAssets(assets);

        res.json({ success: true, message: 'Listing deleted successfully.' });
    } catch (error) {
        console.error('Delete Listing Error:', error);
        res.status(500).json({ success: false, message: 'Unable to delete your listing.' });
    }
});


 // GET DETAILS OF ONE CHICKEN LISTING
app.get('/api/listings/:id', authenticateToken, async (req, res) => {
    try {
        await imageStorageSchemaReady;

        const listingId = Number(req.params.id);

        if (!Number.isInteger(listingId) || listingId <= 0) {
            return res.status(400).json({
                success: false,
                message: 'Invalid chicken listing ID.'
            });
        }

        const [listings] = await db.query(
            `SELECT
                listings.*,
                users.full_name AS seller_name,
                users.phone AS seller_phone,
                users.location AS seller_location,
                users.profile_image AS seller_profile_image
             FROM listings
             JOIN users ON listings.user_id = users.id
             WHERE listings.id = ?
             AND listings.status = 'available'
             AND listings.is_hidden = 0
             AND users.status = 'active'`,
            [listingId]
        );

        if (listings.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'Chicken listing not found or no longer available.'
            });
        }

        res.json({
            success: true,
            listing: normalizeListingImages(listings[0])
        });

    } catch (error) {
        console.error('Listing Details Error:', error);

        res.status(500).json({
            success: false,
            message: 'Unable to retrieve chicken details.'
        });
    }
});


 // PLACE A CHICKEN ORDER
app.post('/api/orders', authenticateToken, async (req, res) => {

    let connection;

    try {
        const listingId = Number(req.body.listing_id);
        const orderQuantity = Number(req.body.quantity);

        // Validate order information
        if (
            !Number.isInteger(listingId) ||
            listingId <= 0 ||
            !Number.isInteger(orderQuantity) ||
            orderQuantity <= 0
        ) {
            return res.status(400).json({
                success: false,
                message: 'Please provide a valid listing and quantity.'
            });
        }

        connection = await db.getConnection();

        await connection.beginTransaction();

        // Lock listing while processing the order
        const [listings] = await connection.query(
            `SELECT listings.id, listings.user_id, listings.price,
                    listings.quantity, listings.status, listings.is_hidden,
                    users.status AS seller_status
             FROM listings
             JOIN users ON users.id = listings.user_id
             WHERE listings.id = ?
             FOR UPDATE`,
            [listingId]
        );

        if (listings.length === 0) {
            await connection.rollback();

            return res.status(404).json({
                success: false,
                message: 'Chicken listing not found.'
            });
        }

        const listing = listings[0];

        // Prevent farmers from ordering their own chickens
        if (Number(listing.user_id) === Number(req.user.id)) {
            await connection.rollback();

            return res.status(403).json({
                success: false,
                message: 'You cannot order your own listing.'
            });
        }

        if (
            listing.status !== 'available' ||
            Number(listing.is_hidden) === 1 ||
            listing.seller_status !== 'active' ||
            Number(listing.quantity) < orderQuantity
        ) {
            await connection.rollback();

            return res.status(400).json({
                success: false,
                message: 'Requested chicken quantity is unavailable.'
            });
        }

        const unitPrice = Number(listing.price);
        const totalAmount = unitPrice * orderQuantity;

        // Save order in database
        const [result] = await connection.query(
            `INSERT INTO orders
             (listing_id, buyer_id, seller_id, quantity,
              unit_price, total_amount, status)
             VALUES (?, ?, ?, ?, ?, ?, 'pending')`,
            [
                listingId,
                req.user.id,
                listing.user_id,
                orderQuantity,
                unitPrice,
                totalAmount
            ]
        );

        // Update available chicken quantity
        const remainingQuantity =
            Number(listing.quantity) - orderQuantity;

        const newStatus =
            remainingQuantity === 0 ? 'sold' : 'available';

        await connection.query(
            `UPDATE listings
             SET quantity = ?, status = ?
             WHERE id = ?`,
            [remainingQuantity, newStatus, listingId]
        );

        await connection.commit();

        res.status(201).json({
            success: true,
            message: 'Your chicken order was placed successfully!',
            orderId: result.insertId,
            totalAmount: totalAmount
        });

    } catch (error) {

        if (connection) {
            await connection.rollback();
        }

        console.error('Order Error:', error);

        res.status(500).json({
            success: false,
            message: 'Unable to place your order.'
        });

    } finally {
        if (connection) {
            connection.release();
        }
    }
});



// GET LOGGED-IN USER
app.get('/api/auth/me', authenticateToken, async (req, res) => {

    try {
        await imageStorageSchemaReady;

        const [users] = await db.query(
            `SELECT id, full_name, email, phone, location, profile_image,
                    role, status
             FROM users WHERE id = ?`,
            [req.user.id]
        );

        if (users.length === 0) {
            return res.status(404).json({
                message: 'User account not found.'
            });
        }

        res.json({
            success: true,
            user: users[0]
        });

    } catch (error) {

        console.error(error);

        res.status(500).json({
            message: 'Unable to retrieve user information.'
        });
    }
});

app.post(
    '/api/auth/profile-image',
    authenticateToken,
    handleProfileImageUpload,
    async (req, res) => {
        let uploadedImage;

        try {
            await imageStorageSchemaReady;

            if (!req.file) {
                return res.status(400).json({
                    success: false,
                    message: 'Choose a profile photo to upload.'
                });
            }

            const [users] = await db.query(
                'SELECT profile_image FROM users WHERE id = ?',
                [req.user.id]
            );

            if (users.length === 0) {
                return res.status(404).json({
                    success: false,
                    message: 'User account not found.'
                });
            }

            uploadedImage = await uploadToCloudinary(
                req.file,
                'Poultry-farm',
                'image'
            );
            await db.query(
                'UPDATE users SET profile_image = ? WHERE id = ?',
                [uploadedImage.url, req.user.id]
            );

            const profileImage = uploadedImage.url;
            uploadedImage = null;
            const previousImage = users[0].profile_image;
            const previousAsset = getCloudinaryAsset(previousImage);

            if (previousAsset) {
                await deleteCloudinaryAssets([previousAsset]);
            }

            res.json({
                success: true,
                message: 'Profile photo updated successfully.',
                user: {
                    profile_image: profileImage
                }
            });
        } catch (error) {
            if (uploadedImage) {
                await deleteCloudinaryAssets([uploadedImage]);
            }

            console.error('Profile image update error:', error);
            res.status(500).json({
                success: false,
                message: 'Unable to update your profile photo.'
            });
        }
    }
);


// =====================================
// GET CUSTOMER ORDERS
// =====================================

app.get('/api/my-orders', authenticateToken, async (req, res) => {
    try {
        const [orders] = await db.query(
            `SELECT
                orders.id,
                orders.listing_id,
                orders.quantity,
                orders.unit_price,
                orders.total_amount,
                orders.status,
                orders.created_at,
                listings.title AS chicken_name,
                listings.chicken_type,
                users.full_name AS seller_name,
                users.phone AS seller_phone
             FROM orders
             JOIN listings ON orders.listing_id = listings.id
             JOIN users ON orders.seller_id = users.id
             WHERE orders.buyer_id = ?
             ORDER BY orders.created_at DESC`,
            [req.user.id]
        );

        res.json({
            success: true,
            orders: orders
        });

    } catch (error) {
        console.error('My orders error:', error);
        res.status(500).json({
            message: 'Unable to retrieve your orders.'
        });
    }
});

app.use((error, req, res, next) => {
    if (res.headersSent) {
        return next(error);
    }

    if (error.type === 'entity.too.large') {
        return res.status(413).json({
            success: false,
            message: 'Request body is too large.'
        });
    }

    if (error.type === 'entity.parse.failed') {
        return res.status(400).json({
            success: false,
            message: 'Request body must contain valid JSON.'
        });
    }

    next(error);
});

// START SERVER
if (require.main === module) {
    app.listen(PORT, () => {
        console.log(`ChickConnect running at http://localhost:${PORT}`);
    });
}

module.exports = app;
