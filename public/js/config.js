[
    ['chickconnect_token', 'chickly_token'],
    ['chickconnect_user', 'chickly_user'],
    ['chickconnect_admin_token', 'chickly_admin_token'],
    ['chickconnect_admin_user', 'chickly_admin_user']
].forEach(([legacyKey, currentKey]) => {
    const currentValue = localStorage.getItem(currentKey);
    const legacyValue = localStorage.getItem(legacyKey);

    if (currentValue === null && legacyValue !== null) {
        localStorage.setItem(currentKey, legacyValue);
    }
});

const API_URL = ['localhost', '127.0.0.1'].includes(window.location.hostname)
    ? ''
    : 'https://poultry-farm-ymvi.onrender.com';

function getPublicImageUrl(value) {
    if (typeof value !== 'string' || !value.trim()) {
        return '';
    }

    const imageUrl = value.trim();
    if (/^https:\/\//i.test(imageUrl)) {
        return imageUrl;
    }

    if (/^\/uploads\/[a-f0-9]{16}\.(?:jpg|png|webp)$/i.test(imageUrl)) {
        return `${API_URL}${imageUrl}`;
    }

    return imageUrl.startsWith('/') && !imageUrl.startsWith('//')
        ? imageUrl
        : '';
}
