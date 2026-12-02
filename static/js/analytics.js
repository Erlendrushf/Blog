(() => {
    'use strict';

    const script = document.currentScript;
    const connectionString = script && script.dataset.connectionString;
    if (location.protocol !== 'https:' || location.hostname !== 'www.errush.org' || !connectionString) return;

    const panel = document.getElementById('analytics-consent');
    const settings = document.getElementById('analytics-settings');
    const accept = document.getElementById('analytics-accept');
    const reject = document.getElementById('analytics-reject');
    const message = document.getElementById('analytics-message');
    if (!panel || !settings || !accept || !reject || !message) {
        console.error('Analytics consent controls are missing.');
        return;
    }

    const storageKey = 'blog-analytics-consent';
    let preference;
    let insights;
    let loading = false;
    let tracked = false;

    try {
        preference = localStorage.getItem(storageKey);
    } catch (error) {
        console.error('Analytics preference could not be read.', error);
    }

    function startAnalytics() {
        if (preference !== 'allow' || loading || tracked) return;
        if (insights) {
            insights.config.disableTelemetry = false;
            insights.trackPageView({ name: location.pathname, uri: location.origin + location.pathname, refUri: '' });
            tracked = true;
            return;
        }

        loading = true;
        const sdk = document.createElement('script');
        sdk.src = 'https://js.monitor.azure.com/scripts/b/ai.3.4.6.gbl.min.js';
        sdk.async = true;
        sdk.onload = () => {
            loading = false;
            if (preference !== 'allow') return;
            try {
                const instance = new window.Microsoft.ApplicationInsights.ApplicationInsights({
                    config: {
                        connectionString,
                        disableCookiesUsage: true,
                        isStorageUseDisabled: true,
                        disableAjaxTracking: true,
                        disableFetchTracking: true,
                        disableExceptionTracking: true,
                        disableCorrelationHeaders: true,
                        enableAutoRouteTracking: false
                    }
                });
                instance.loadAppInsights();
                instance.getTraceCtx().pageName = location.pathname;
                instance.addTelemetryInitializer(item => {
                    if (preference !== 'allow' || item.baseType !== 'PageviewData') return false;
                    if (item.baseData) delete item.baseData.refUri;
                    if (item.baseData && item.baseData.properties) {
                        delete item.baseData.properties.refUri;
                    }
                    return true;
                });
                insights = instance;
                insights.trackPageView({ name: location.pathname, uri: location.origin + location.pathname, refUri: '' });
                tracked = true;
            } catch (error) {
                console.error('Analytics could not be initialized.', error);
                message.textContent = 'Analytics could not be started.';
            }
        };
        sdk.onerror = () => {
            loading = false;
            console.error('Application Insights SDK could not be loaded.');
            message.textContent = 'Analytics could not be loaded.';
        };
        document.head.appendChild(sdk);
    }

    function savePreference(value) {
        try {
            localStorage.setItem(storageKey, value);
        } catch (error) {
            console.error('Analytics preference could not be saved.', error);
            message.textContent = 'Your choice could not be saved. Analytics is off for this page, but your previous choice may return on your next visit.';
            stopAnalytics();
            preference = 'deny';
            return;
        }
        preference = value;
        message.textContent = '';
        panel.hidden = true;
        settings.focus();
        if (value === 'allow') startAnalytics();
        else stopAnalytics();
    }

    function stopAnalytics() {
        if (!insights) return;
        insights.config.disableTelemetry = true;
        // The SDK applies configuration asynchronously; flushing while disabled clears its queued events.
        setTimeout(() => insights.flush(), 0);
    }

    settings.hidden = false;
    settings.addEventListener('click', () => {
        panel.hidden = false;
        accept.focus();
    });
    accept.addEventListener('click', () => savePreference('allow'));
    reject.addEventListener('click', () => savePreference('deny'));
    if (preference !== 'allow' && preference !== 'deny') panel.hidden = false;
    if (preference === 'allow') startAnalytics();
})();
