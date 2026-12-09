const sellForm = document.getElementById('sellForm');
const sellMessage = document.getElementById('sellMessage');
const imageInput = document.getElementById('image');
const imagePreviewGallery = document.getElementById('imagePreviewGallery');
const previewText = document.getElementById('previewText');
const videoInput = document.getElementById('listingVideo');
const videoPreview = document.getElementById('listingVideoPreview');
const token = localStorage.getItem('chickconnect_token');
const allowedImageTypes = ['image/jpeg', 'image/png', 'image/webp'];
const allowedVideoTypes = ['video/mp4', 'video/webm'];
const maximumImageSize = 5 * 1024 * 1024;
const maximumVideoSize = 50 * 1024 * 1024;
let videoPreviewUrl = '';
let imagePreviewGeneration = 0;

if (!token) {
    window.location.href = 'login.html';
}

function clearImagePreviews() {
    imagePreviewGeneration += 1;
    imagePreviewGallery.innerHTML = '';
    previewText.hidden = false;
    previewText.textContent = 'Your selected images will appear here.';
}

function clearVideoPreview() {
    if (videoPreviewUrl) {
        URL.revokeObjectURL(videoPreviewUrl);
        videoPreviewUrl = '';
    }

    videoPreview.pause();
    videoPreview.removeAttribute('src');
    videoPreview.load();
    videoPreview.hidden = true;
}

function readImageAsDataUrl(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.addEventListener('load', () => {
            if (typeof reader.result !== 'string') {
                reject(new Error('The selected image could not be read.'));
                return;
            }

            resolve(reader.result);
        });
        reader.addEventListener('error', () => {
            reject(reader.error || new Error('The selected image could not be read.'));
        });
        reader.readAsDataURL(file);
    });
}

async function showImagePreviews(files) {
    clearImagePreviews();

    if (!files.length) {
        return;
    }

    const generation = imagePreviewGeneration;
    previewText.hidden = true;

    try {
        const imageSources = await Promise.all(files.map(readImageAsDataUrl));
        if (generation !== imagePreviewGeneration) {
            return;
        }

        imageSources.forEach((source, index) => {
            const image = document.createElement('img');
            image.src = source;
            image.alt = `Selected chicken photo ${index + 1}`;
            image.loading = 'lazy';
            imagePreviewGallery.appendChild(image);
        });
    } catch (error) {
        if (generation !== imagePreviewGeneration) {
            return;
        }

        clearImagePreviews();
        console.error('Image preview error:', error);
        window.showToast('Unable to preview the selected images. Please try again.', 'error');
    }
}

imageInput.addEventListener('change', function () {
    const files = Array.from(this.files || []);

    if (files.length > 5) {
        window.showToast('Select no more than 5 chicken images.', 'warning');
        this.value = '';
        showImagePreviews([]);
        return;
    }

    const invalidFile = files.find(file =>
        !allowedImageTypes.includes(file.type) || file.size > maximumImageSize
    );

    if (invalidFile) {
        const message = invalidFile.size > maximumImageSize
            ? 'Each chicken image must be 5 MB or smaller.'
            : 'Please select JPG, PNG, or WebP images.';
        window.showToast(message, 'warning');
        this.value = '';
        showImagePreviews([]);
        return;
    }

    showImagePreviews(files);
});

videoInput.addEventListener('change', function () {
    clearVideoPreview();

    const file = this.files && this.files[0];
    if (!file) {
        return;
    }

    if (!allowedVideoTypes.includes(file.type)) {
        window.showToast('Choose an MP4 or WebM video.', 'warning');
        this.value = '';
        return;
    }

    if (file.size > maximumVideoSize) {
        window.showToast('The listing video must be 50 MB or smaller.', 'warning');
        this.value = '';
        return;
    }

    videoPreviewUrl = URL.createObjectURL(file);
    videoPreview.src = videoPreviewUrl;
    videoPreview.hidden = false;
});

sellForm.addEventListener('submit', async function (event) {
    event.preventDefault();

    const submitButton = sellForm.querySelector('[type="submit"]');
    const formData = new FormData(sellForm);
    sellMessage.textContent = 'Publishing your listing...';
    submitButton.disabled = true;

    try {
        const response = await fetch(`${API_URL}/api/listings`, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${token}`
            },
            body: formData
        });

        const responseText = await response.text();
        let data;

        try {
            data = JSON.parse(responseText);
        } catch (error) {
            throw new Error('The server returned an invalid response. Please try again.');
        }

        if (!response.ok) {
            throw new Error(data.message || 'Unable to publish listing.');
        }

        sellMessage.textContent = '';
        window.showToast(
            data.message || 'Listing published successfully!',
            'success'
        );

        sellForm.reset();
        showImagePreviews([]);
        clearVideoPreview();

    } catch (error) {
        console.error('Publishing error:', error);
        sellMessage.textContent = '';
        window.showToast(error.message || 'Unable to publish listing.', 'error');
    } finally {
        submitButton.disabled = false;
    }
});

window.addEventListener('beforeunload', () => {
    clearImagePreviews();
    clearVideoPreview();
});
