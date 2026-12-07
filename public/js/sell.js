const sellForm = document.getElementById('sellForm');
const sellMessage = document.getElementById('sellMessage');
const imageInput = document.getElementById('image');
const imagePreviewGallery = document.getElementById('imagePreviewGallery');
const previewText = document.getElementById('previewText');
const token = localStorage.getItem('chickconnect_token');
const allowedImageTypes = ['image/jpeg', 'image/png', 'image/webp'];
const maximumImageSize = 5 * 1024 * 1024;
let previewUrls = [];

if (!token) {
    window.location.href = 'login.html';
}

function clearImagePreviews() {
    previewUrls.forEach(url => URL.revokeObjectURL(url));
    previewUrls = [];
    imagePreviewGallery.innerHTML = '';
    previewText.hidden = false;
    previewText.textContent = 'Your selected images will appear here.';
}

function showImagePreviews(files) {
    clearImagePreviews();

    if (!files.length) {
        return;
    }

    previewText.hidden = true;

    files.forEach((file, index) => {
        const previewUrl = URL.createObjectURL(file);
        previewUrls.push(previewUrl);

        const image = document.createElement('img');
        image.src = previewUrl;
        image.alt = `Selected chicken photo ${index + 1}`;
        image.loading = 'lazy';
        imagePreviewGallery.appendChild(image);
    });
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

    } catch (error) {
        console.error('Publishing error:', error);
        sellMessage.textContent = '';
        window.showToast(error.message || 'Unable to publish listing.', 'error');
    } finally {
        submitButton.disabled = false;
    }
});

window.addEventListener('beforeunload', clearImagePreviews);
