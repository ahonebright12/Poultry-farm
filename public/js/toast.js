const toastTypes = {
    success: { icon: 'icon-check-circle', label: 'Success' },
    error: { icon: 'icon-alert', label: 'Error' },
    warning: { icon: 'icon-alert', label: 'Warning' },
    information: { icon: 'icon-info', label: 'Information' }
};

function normalizeToastMessage(message) {
    if (typeof message !== 'string' || !message.trim()) {
        throw new TypeError('Toast message must be a non-empty string.');
    }

    return message.trim();
}

function normalizeToastType(type) {
    const normalizedType = type === 'info' ? 'information' : type;

    if (!Object.prototype.hasOwnProperty.call(toastTypes, normalizedType)) {
        throw new TypeError(`Unsupported toast type: ${type}`);
    }

    return normalizedType;
}

function showToast(message, type = 'information', duration = 4000) {
    const textContent = normalizeToastMessage(message);
    const normalizedType = normalizeToastType(type);
    const config = toastTypes[normalizedType];

    let container = document.getElementById('chickly-toast-container');

    if (!container) {
        container = document.createElement('div');
        container.id = 'chickly-toast-container';
        container.className = 'toast-container';
        container.setAttribute('role', 'region');
        container.setAttribute('aria-label', 'Notifications');
        container.setAttribute('aria-live', 'polite');
        container.setAttribute('aria-relevant', 'additions');
        document.body.appendChild(container);
    }

    const toast = document.createElement('div');
    toast.className = `toast toast--${normalizedType}`;
    toast.setAttribute('role', normalizedType === 'error' ? 'alert' : 'status');

    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.setAttribute('class', 'toast-icon app-icon');
    icon.setAttribute('aria-hidden', 'true');
    icon.setAttribute('viewBox', '0 0 24 24');
    const iconUse = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    iconUse.setAttribute('href', `/icons.svg#${config.icon}`);
    icon.appendChild(iconUse);

    const content = document.createElement('div');
    content.className = 'toast-content';

    const title = document.createElement('strong');
    title.className = 'toast-title';
    title.textContent = config.label;

    const text = document.createElement('span');
    text.className = 'toast-message';
    text.textContent = textContent;

    const closeButton = document.createElement('button');
    closeButton.className = 'toast-close';
    closeButton.type = 'button';
    closeButton.setAttribute('aria-label', 'Dismiss notification');
    closeButton.innerHTML = '<svg class="app-icon" aria-hidden="true"><use href="/icons.svg#icon-x"></use></svg>';

    content.append(title, text);
    toast.append(icon, content, closeButton);
    container.appendChild(toast);

    let dismissalTimer;

    const dismiss = () => {
        if (toast.classList.contains('is-leaving')) return;

        window.clearTimeout(dismissalTimer);
        toast.classList.remove('is-visible');
        toast.classList.add('is-leaving');
        window.setTimeout(() => toast.remove(), 300);
    };

    closeButton.addEventListener('click', dismiss);

    const timeout = Number.isFinite(duration) && duration > 0 ? duration : 4000;
    dismissalTimer = window.setTimeout(dismiss, timeout);
    window.requestAnimationFrame(() => toast.classList.add('is-visible'));
}

function queueToast(message, type = 'information') {
    const notification = {
        message: normalizeToastMessage(message),
        type: normalizeToastType(type)
    };

    try {
        window.sessionStorage.setItem(
            'chickly-pending-toast',
            JSON.stringify(notification)
        );
        return true;
    } catch (error) {
        console.error('Unable to queue toast for the next page:', error);
        showToast(notification.message, notification.type);
        return false;
    }
}

function restoreQueuedToast() {
    try {
        const storedNotification = window.sessionStorage.getItem('chickly-pending-toast');

        if (!storedNotification) return;

        window.sessionStorage.removeItem('chickly-pending-toast');
        const notification = JSON.parse(storedNotification);

        if (!notification || typeof notification !== 'object') {
            throw new TypeError('Queued toast notification is invalid.');
        }

        showToast(notification.message, notification.type);
    } catch (error) {
        console.error('Unable to restore queued toast notification:', error);
    }
}

window.showToast = showToast;
window.queueToast = queueToast;
restoreQueuedToast();