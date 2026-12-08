const API_URL = 'https://poultry-farm-ymvi.onrender.com';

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
