
const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const { rateLimit } = require('express-rate-limit');
const helmet = require('helmet');
const cors = require('cors');
const db = require('../config/database');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const jwtSecret = process.env.JWT_SECRET;
const publicDirectory = path.resolve(__dirname, '..', 'public');
const uploadDirectory = path.join(publicDirectory, 'uploads');
const isVercel = process.env.VERCEL === '1';
const imageExtensions = {
    'image/jpeg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp'
};

if (!jwtSecret || Buffer.byteLength(jwtSecret, 'utf8') < 32) {
    throw new Error(
        'JWT_SECRET must be set to a random value of at least 32 bytes in server/.env.'
    );
}

// The default in-memory store is intended for a single server instance.
const loginRateLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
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

if (!isVercel) {
    fs.mkdirSync(uploadDirectory, { recursive: true });
}

const imageStorage = isVercel
    ? multer.memoryStorage()
    : multer.diskStorage({
        destination: uploadDirectory,
        filename: (req, file, callback) => {
            callback(
                null,
                `${crypto.randomBytes(8).toString('hex')}${imageExtensions[file.mimetype]}`
            );
        }
    });

function filterImageFile(req, file, callback) {
    if (!imageExtensions[file.mimetype]) {
        const error = new Error('Please upload JPG, PNG, or WebP images only.');
        error.code = 'UNSUPPORTED_IMAGE_TYPE';
        return callback(error);
    }

    callback(null, true);
}

const listingImageUpload = multer({
    storage: imageStorage,
    limits: {
        files: 5,
        fileSize: 5 * 1024 * 1024
    },
    fileFilter: filterImageFile
});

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
            connectSrc: ["'self'", 'https://poultry-farm-ymvi.onrender.com'],
            fontSrc: ["'self'", 'https://fonts.gstatic.com'],
            formAction: ["'self'"],
            frameAncestors: ["'none'"],
            imgSrc: ["'self'", 'data:', 'https:'],
            objectSrc: ["'none'"],
            scriptSrc: ["'self'"],
            styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
            upgradeInsecureRequests: process.env.NODE_ENV === 'production' ? [] : null
        }
    }
}));
app.use(cors({
    origin: [
        'https://poultry-farm-4rj04t4tl-ahonebright12.vercel.app'
    ],
    credentials: true
}));
app.use(express.json({ limit: '32kb' }));
app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
});
app.use(express.static(publicDirectory));

async function removeUploadedImages(files) {
    await Promise.all((files || []).map(async file => {
        if (!file || !file.path) {
            return;
        }

        try {
            await fs.promises.unlink(file.path);
        } catch (error) {
            if (error.code !== 'ENOENT') {
                console.error('Unable to remove uploaded listing image:', error);
            }
        }
    }));
}

function handleListingImageUpload(req, res, next) {
    listingImageUpload.array('images', 5)(req, res, async error => {
        if (!error) {
            if (isVercel && req.files && req.files.length > 0) {
                return res.status(503).json({
                    success: false,
                    message: 'Photo uploads are not enabled for this Vercel deployment yet.'
                });
            }

            return next();
        }

        await removeUploadedImages(req.files);

        if (error instanceof multer.MulterError || error.code === 'UNSUPPORTED_IMAGE_TYPE') {
            const message = error.code === 'LIMIT_FILE_SIZE'
                ? 'Each chicken image must be 5 MB or smaller.'
                : error.code === 'LIMIT_FILE_COUNT' || error.code === 'LIMIT_UNEXPECTED_FILE'
                    ? 'You can upload up to 5 chicken images.'
                    : error.message;

            return res.status(400).json({ message });
        }

        console.error('Listing image upload error:', error);
        return res.status(500).json({ message: 'Unable to upload chicken images.' });
    });
}

function handleProfileImageUpload(req, res, next) {
    profileImageUpload.single('profileImage')(req, res, async error => {
        if (!error) {
            if (isVercel && req.file) {
                return res.status(503).json({
                    success: false,
                    message: 'Photo uploads are not enabled for this Vercel deployment yet.'
                });
            }

            return next();
        }

        await removeUploadedImages(req.file ? [req.file] : req.files);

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

async function ensureProfileImageColumn() {
    const [columns] = await db.query(
        "SHOW COLUMNS FROM users LIKE 'profile_image'"
    );

    if (columns.length === 0) {
        await db.query(
            'ALTER TABLE users ADD COLUMN profile_image VARCHAR(255) NULL'
        );
    }
}

const profileImageSchemaReady = ensureProfileImageColumn();
profileImageSchemaReady.catch(error => {
    console.error('Unable to prepare profile photo storage:', error);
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
        await profileImageSchemaReady;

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
                profile_image: user.profile_image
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
function authenticateToken(req, res, next) {

    const authHeader = req.headers.authorization || '';
    const bearerMatch = /^Bearer\s+(\S+)$/i.exec(authHeader);
    if (!bearerMatch) {
        return res.status(401).json({
            message: 'Please login first.'
        });
    }

    jwt.verify(bearerMatch[1], jwtSecret, { algorithms: ['HS256'] }, (error, user) => {

        if (error) {
            return res.status(403).json({
                message: 'Invalid or expired session.'
            });
        }

        req.user = user;
        next();
    });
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
app.post('/api/listings', authenticateToken, handleListingImageUpload, async (req, res) => {
    const uploadedFiles = req.files || [];

    try {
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
            await removeUploadedImages(uploadedFiles);
            return res.status(400).json({
                message: 'Please complete all required fields.'
            });
        }

        if (Number(quantity) <= 0 || Number(price) <= 0) {
            await removeUploadedImages(uploadedFiles);
            return res.status(400).json({
                message: 'Quantity and price must be greater than zero.'
            });
        }

        const images = uploadedFiles.length
            ? uploadedFiles.map(file => `/uploads/${file.filename}`)
            : getListingImages(req.body.image);
        const storedImages = images.length > 1
            ? JSON.stringify(images)
            : images[0] || null;

        if (typeof storedImages === 'string' && storedImages.length > 255) {
            await removeUploadedImages(uploadedFiles);
            return res.status(400).json({
                message: 'The selected images could not be saved. Please select fewer images.'
            });
        }

        // Save listing in MySQL
        const [result] = await db.query(
            `INSERT INTO listings
            (user_id, title, description, chicken_type,
             quantity, price, location, image, status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'available')`,
            [
                req.user.id,
                title,
                description || '',
                chicken_type,
                Number(quantity),
                Number(price),
                location,
                storedImages
            ]
        );

        res.status(201).json({
            success: true,
            message: 'Your chicken listing was created successfully!',
            listingId: result.insertId
        });

    } catch (error) {
        await removeUploadedImages(uploadedFiles);
        console.error('Listing Error:', error);

        res.status(500).json({
            message: 'Unable to create your listing.'
        });
    }
});


// GET ALL AVAILABLE CHICKEN LISTINGS
app.get('/api/listings', authenticateToken, async (req, res) => {
    try {
        await profileImageSchemaReady;

        const [listings] = await db.query(`
            SELECT
                listings.*,
                users.full_name AS seller_name,
                users.profile_image AS seller_profile_image
            FROM listings
            JOIN users ON listings.user_id = users.id
            WHERE listings.status = 'available'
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
        const [listings] = await db.query(
            `SELECT id, title, description, chicken_type,
                    quantity, price, location, image, status, created_at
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
        const listingId = Number(req.params.id);

        if (!Number.isInteger(listingId) || listingId <= 0) {
            return res.status(400).json({ success: false, message: 'Invalid chicken listing ID.' });
        }

        const [result] = await db.query(
            'DELETE FROM listings WHERE id = ? AND user_id = ?',
            [listingId, req.user.id]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({ success: false, message: 'Listing not found.' });
        }

        res.json({ success: true, message: 'Listing deleted successfully.' });
    } catch (error) {
        console.error('Delete Listing Error:', error);
        res.status(500).json({ success: false, message: 'Unable to delete your listing.' });
    }
});


 // GET DETAILS OF ONE CHICKEN LISTING
app.get('/api/listings/:id', authenticateToken, async (req, res) => {
    try {
        await profileImageSchemaReady;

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
             AND listings.status = 'available'`,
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
            `SELECT id, user_id, price, quantity, status
             FROM listings
             WHERE id = ?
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
        await profileImageSchemaReady;

        const [users] = await db.query(
            `SELECT id, full_name, email, phone, location, profile_image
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
        try {
            await profileImageSchemaReady;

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
                await removeUploadedImages([req.file]);
                return res.status(404).json({
                    success: false,
                    message: 'User account not found.'
                });
            }

            const profileImage = `/uploads/${req.file.filename}`;
            await db.query(
                'UPDATE users SET profile_image = ? WHERE id = ?',
                [profileImage, req.user.id]
            );

            const previousImage = users[0].profile_image;
            const previousFilename = typeof previousImage === 'string'
                ? previousImage.match(/^\/uploads\/([a-f0-9]{16}\.(?:jpg|png|webp))$/i)
                : null;

            if (previousFilename) {
                await removeUploadedImages([{
                    path: path.join(uploadDirectory, previousFilename[1])
                }]);
            }

            res.json({
                success: true,
                message: 'Profile photo updated successfully.',
                user: {
                    profile_image: profileImage
                }
            });
        } catch (error) {
            if (req.file) {
                await removeUploadedImages([req.file]);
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
