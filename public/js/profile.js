const profileToken = localStorage.getItem('chickconnect_token');
const profileImagePattern = /^\/uploads\/[a-f0-9]{16}\.(?:jpg|png|webp)$/i;

function renderProfileAvatars(user) {
    const name = String(user.full_name || 'C').trim();
    const initial = name.charAt(0).toUpperCase() || 'C';
    const imagePath = typeof user.profile_image === 'string' &&
        profileImagePattern.test(user.profile_image)
        ? user.profile_image
        : '';

    document.querySelectorAll('[data-profile-avatar]').forEach(avatar => {
        avatar.textContent = initial;

        if (!imagePath) {
            avatar.classList.remove('has-profile-photo');
            return;
        }

        const image = document.createElement('img');
        image.src = imagePath;
        image.alt = '';
        image.onerror = () => {
            image.remove();
            avatar.classList.remove('has-profile-photo');
        };

        avatar.classList.add('has-profile-photo');
        avatar.appendChild(image);
    });
}

window.renderProfileAvatars = renderProfileAvatars;

try {
    const savedUser = JSON.parse(localStorage.getItem('chickconnect_user') || 'null');
    if (savedUser) renderProfileAvatars(savedUser);
} catch (error) {
    console.error('Unable to load the saved user profile:', error);
}

document.addEventListener('click', event => {
    const trigger = event.target.closest('.profile-photo-trigger, .profile-photo-change');
    if (!trigger) return;

    const profile = trigger.closest('.sidebar-profile');
    const input = profile && profile.querySelector('.profile-photo-input');
    if (input) input.click();
});

document.addEventListener('change', async event => {
    const input = event.target.closest('.profile-photo-input');
    if (!input || !input.files || !input.files.length) return;

    const file = input.files[0];
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
        window.showToast('Choose a JPG, PNG, or WebP image.', 'warning');
        input.value = '';
        return;
    }

    if (file.size > 5 * 1024 * 1024) {
        window.showToast('Your profile photo must be 5 MB or smaller.', 'warning');
        input.value = '';
        return;
    }

    const triggers = document.querySelectorAll('.profile-photo-trigger, .profile-photo-change');
    triggers.forEach(button => {
        button.disabled = true;
    });

    try {
        const formData = new FormData();
        formData.append('profileImage', file);

        const response = await fetch(`${API_URL}/api/auth/profile-image`, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${profileToken}`,
                'Accept': 'application/json'
            },
            body: formData
        });

        const contentType = response.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
            const responseText = await response.text();
            console.error('Unexpected profile image response:', {
                status: response.status,
                contentType,
                response: responseText.substring(0, 500)
            });
            throw new Error(
                `The server returned an unexpected response (HTTP ${response.status}).`
            );
        }

        const data = await response.json();
        if (!response.ok) {
            throw new Error(data.message || 'Unable to update your profile photo.');
        }

        if (!data.user || !data.user.profile_image) {
            throw new Error('The server did not return the saved profile photo.');
        }

        const savedUser = JSON.parse(localStorage.getItem('chickconnect_user') || '{}');
        const updatedUser = { ...savedUser, ...data.user };
        localStorage.setItem('chickconnect_user', JSON.stringify(updatedUser));
        renderProfileAvatars(updatedUser);
        window.showToast(data.message || 'Profile photo updated.', 'success');
    } catch (error) {
        console.error('Profile photo upload error:', error);
        window.showToast(error.message || 'Unable to update your profile photo.', 'error');
    } finally {
        input.value = '';
        triggers.forEach(button => {
            button.disabled = false;
        });
    }
});
