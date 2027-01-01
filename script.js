
/* =========================================================
   QRINNOVA - GPS ARRIVAL SYSTEM
   Client: Ayodhya Garden Hotel, Mandya
   ========================================================= */

"use strict";

/* ---------------------------------------------------------
   1. CLIENT SETTINGS
   Change these values for another client.
--------------------------------------------------------- */

const CONFIG = Object.freeze({

    venueName: "8MGX+4V3 VTU PG Studies MCA, MBA and MTech, Sathgalli, Rammanahalli, Karnataka 570029",

    venueLat: 12.325804,
    venueLng: 76.699837,

    arrivalRadius: 100,
    maximumAccuracy: 100,

    requiredConfirmations: 3,
    minimumConfirmationInterval: 1500,
    maximumConfirmationGap: 10000,

    gpsTimeout: 30000,
    maximumAge: 0,

    // Reject GPS samples older than this.
    maximumPositionAge: 30000,

    // Allow a small clock difference from the device.
    maximumFutureTimestamp: 5000
});


/* ---------------------------------------------------------
   2. HTML ELEMENTS
--------------------------------------------------------- */

const mapBtn = document.getElementById("mapBtn");

const welcome = document.getElementById("welcomeSection");
const thankYou = document.getElementById("thankYouSection");

const welcomeVideo = document.getElementById("welcomeVideo");
const thankYouVideo = document.getElementById("thankYouVideo");


/* ---------------------------------------------------------
   3. SYSTEM STATE
--------------------------------------------------------- */

let arrived = false;
let pageActive = !document.hidden;

let watchId = null;
let trackingStarted = false;
let trackingSession = 0;

let arrivalConfirmations = 0;
let lastConfirmationTime = 0;
let lastPositionTimestamp = 0;

let permissionStatus = null;
let permissionCheckInProgress = false;
let permissionRecheckRequested = false;


/* ---------------------------------------------------------
   4. VALIDATE CONFIGURATION AND HTML
--------------------------------------------------------- */

function validatePage() {

    const elementsExist = Boolean(
        mapBtn &&
        welcome &&
        thankYou &&
        welcomeVideo &&
        thankYouVideo
    );

    const validCoordinates =
        Number.isFinite(CONFIG.venueLat) &&
        Number.isFinite(CONFIG.venueLng) &&
        CONFIG.venueLat >= -90 &&
        CONFIG.venueLat <= 90 &&
        CONFIG.venueLng >= -180 &&
        CONFIG.venueLng <= 180;

    const validSettings =
        CONFIG.arrivalRadius > 0 &&
        CONFIG.maximumAccuracy > 0 &&
        CONFIG.requiredConfirmations >= 1 &&
        CONFIG.minimumConfirmationInterval > 0 &&
        CONFIG.maximumConfirmationGap >=
            CONFIG.minimumConfirmationInterval &&
        CONFIG.maximumPositionAge > 0;

    return (
        elementsExist &&
        validCoordinates &&
        validSettings
    );
}


/* ---------------------------------------------------------
   5. INITIALIZE EXPERIENCE
--------------------------------------------------------- */

function initializeExperience() {

    arrived = false;

    resetConfirmations();
    lastPositionTimestamp = 0;

    welcome.hidden = false;
    thankYou.hidden = true;

    welcomeVideo.pause();
    thankYouVideo.pause();

    try {
        welcomeVideo.currentTime = 0;
        thankYouVideo.currentTime = 0;
    } catch (_) {
        // Video reset is optional.
    }
}


/* ---------------------------------------------------------
   6. RESET ARRIVAL CONFIRMATIONS
--------------------------------------------------------- */

function resetConfirmations() {

    arrivalConfirmations = 0;
    lastConfirmationTime = 0;

    // Do not reset lastPositionTimestamp here.
    // This prevents an already processed GPS sample
    // from being counted again.
}


/* ---------------------------------------------------------
   7. STOP GPS TRACKING SAFELY
--------------------------------------------------------- */

function stopLocationTracking() {

    // Invalidate callbacks from previous GPS sessions.
    trackingSession++;

    if (
        watchId !== null &&
        navigator.geolocation
    ) {
        navigator.geolocation.clearWatch(watchId);
    }

    watchId = null;
    trackingStarted = false;
}


/* ---------------------------------------------------------
   8. CALCULATE DISTANCE
--------------------------------------------------------- */

function calculateDistance(lat1, lon1, lat2, lon2) {

    const earthRadius = 6371000;

    const toRadians = degrees =>
        degrees * Math.PI / 180;

    const dLat = toRadians(lat2 - lat1);
    const dLon = toRadians(lon2 - lon1);

    const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(toRadians(lat1)) *
        Math.cos(toRadians(lat2)) *
        Math.sin(dLon / 2) ** 2;

    const safeA = Math.max(0, Math.min(1, a));

    return earthRadius * 2 * Math.atan2(
        Math.sqrt(safeA),
        Math.sqrt(1 - safeA)
    );
}


/* ---------------------------------------------------------
   9. VALIDATE GPS READING
--------------------------------------------------------- */

function isValidPosition(position) {

    if (!position || !position.coords) {
        return false;
    }

    const {
        latitude,
        longitude,
        accuracy
    } = position.coords;

    return (
        Number.isFinite(latitude) &&
        Number.isFinite(longitude) &&
        Number.isFinite(accuracy) &&

        latitude >= -90 &&
        latitude <= 90 &&

        longitude >= -180 &&
        longitude <= 180 &&

        accuracy > 0 &&
        accuracy <= CONFIG.maximumAccuracy
    );
}


/* ---------------------------------------------------------
   10. SHOW THANK-YOU EXPERIENCE
--------------------------------------------------------- */

function showThankYouSection() {

    if (arrived || !pageActive) {
        return;
    }

    arrived = true;

    // Stop GPS immediately after arrival.
    stopLocationTracking();

    // Switch sections.
    welcome.hidden = true;
    thankYou.hidden = false;

    // Stop and reset welcome video.
    welcomeVideo.pause();

    try {
        welcomeVideo.currentTime = 0;
        thankYouVideo.currentTime = 0;
    } catch (_) {
        // Video reset is optional.
    }

    // Guest can manually press Play.
    thankYouVideo.pause();
}


/* ---------------------------------------------------------
   11. PROCESS GPS READING
--------------------------------------------------------- */

function processLocation(position, session) {

    if (
        arrived ||
        !pageActive ||
        session !== trackingSession
    ) {
        return;
    }

    if (!isValidPosition(position)) {
        resetConfirmations();
        return;
    }

    const {
        latitude,
        longitude,
        accuracy
    } = position.coords;

    const positionTimestamp = position.timestamp;

    if (
        !Number.isFinite(positionTimestamp) ||
        positionTimestamp <= 0
    ) {
        resetConfirmations();
        return;
    }

    // Reject duplicate or older GPS samples.
    if (positionTimestamp <= lastPositionTimestamp) {
        return;
    }

    // Remember this sample so it cannot be counted twice.
    lastPositionTimestamp = positionTimestamp;

    // Reject old readings and unreasonable future timestamps.
    const sampleAge = Date.now() - positionTimestamp;

    if (
        sampleAge > CONFIG.maximumPositionAge ||
        sampleAge < -CONFIG.maximumFutureTimestamp
    ) {
        resetConfirmations();
        return;
    }

    const distance = calculateDistance(
        latitude,
        longitude,
        CONFIG.venueLat,
        CONFIG.venueLng
    );

    // Both distance and accuracy must be acceptable.
    if (
        distance > CONFIG.arrivalRadius ||
        accuracy > CONFIG.maximumAccuracy
    ) {
        resetConfirmations();
        return;
    }

    const now = Date.now();

    if (lastConfirmationTime !== 0) {

        const timeGap = now - lastConfirmationTime;

        // Do not count readings that arrive too close together.
        if (timeGap < CONFIG.minimumConfirmationInterval) {
            return;
        }

        // Restart the sequence if readings are too far apart.
        if (timeGap > CONFIG.maximumConfirmationGap) {
            arrivalConfirmations = 0;
            lastConfirmationTime = 0;
        }
    }

    lastConfirmationTime = now;
    arrivalConfirmations++;

    if (
        arrivalConfirmations >= CONFIG.requiredConfirmations
    ) {
        showThankYouSection();
    }
}


/* ---------------------------------------------------------
   12. GPS ERROR HANDLING
--------------------------------------------------------- */

function handleLocationError(error, session) {

    if (
        arrived ||
        session !== trackingSession
    ) {
        return;
    }

    resetConfirmations();

    if (error && error.code === 1) {

        // Permission denied.
        stopLocationTracking();
    }

    // No GPS status or error messages are shown to customers.
    // Other temporary errors do not automatically end the watcher.
}


/* ---------------------------------------------------------
   13. START GPS TRACKING
--------------------------------------------------------- */

function startLocationTracking() {

    if (
        arrived ||
        !pageActive ||
        trackingStarted ||
        watchId !== null
    ) {
        return;
    }

    if (!navigator.geolocation) {
        return;
    }

    trackingStarted = true;

    const session = ++trackingSession;

    try {

        watchId = navigator.geolocation.watchPosition(

            position => {
                processLocation(position, session);
            },

            error => {
                handleLocationError(error, session);
            },

            {
                enableHighAccuracy: true,
                maximumAge: CONFIG.maximumAge,
                timeout: CONFIG.gpsTimeout
            }
        );

    } catch (_) {

        trackingSession++;

        watchId = null;
        trackingStarted = false;
    }
}


/* ---------------------------------------------------------
   14. CHECK LOCATION PERMISSION
--------------------------------------------------------- */

async function checkLocationPermission() {

    if (arrived || !pageActive) {
        return;
    }

    // Avoid overlapping permission checks.
    if (permissionCheckInProgress) {
        permissionRecheckRequested = true;
        return;
    }

    permissionCheckInProgress = true;
    permissionRecheckRequested = false;

    try {

        // Fallback for browsers without Permissions API.
        if (
            !navigator.permissions ||
            typeof navigator.permissions.query !== "function"
        ) {
            startLocationTracking();
            return;
        }

        const status = await navigator.permissions.query({
            name: "geolocation"
        });

        if (arrived || !pageActive) {
            return;
        }

        permissionStatus = status;

        // React to permission changes where supported.
        permissionStatus.onchange = function () {

            if (arrived || !pageActive) {
                return;
            }

            if (permissionStatus.state === "granted") {
                startLocationTracking();
            }

            if (permissionStatus.state === "denied") {
                resetConfirmations();
                stopLocationTracking();
            }
        };

        if (status.state === "denied") {
            stopLocationTracking();
            return;
        }

        // "prompt" starts geolocation and lets the browser
        // handle its normal location permission request.
        startLocationTracking();

    } catch (_) {

        // Use normal browser geolocation as fallback.
        startLocationTracking();

    } finally {

        permissionCheckInProgress = false;

        // Retry if the page became active during a check.
        if (
            permissionRecheckRequested &&
            pageActive &&
            !arrived
        ) {
            permissionRecheckRequested = false;
            checkLocationPermission();
        }
    }
}


/* ---------------------------------------------------------
   15. RESUME AFTER RETURNING TO QRINNOVA
--------------------------------------------------------- */

function resumeLocationTracking() {

    if (arrived) {
        return;
    }

    pageActive = !document.hidden;

    if (!pageActive) {
        stopLocationTracking();
        return;
    }

    // Require a fresh sequence after returning.
    resetConfirmations();

    checkLocationPermission();
}


/* ---------------------------------------------------------
   16. GOOGLE MAPS NAVIGATION
   Original destination and URL structure preserved.
--------------------------------------------------------- */

if (mapBtn) {

    mapBtn.addEventListener("click", function () {

        if (arrived) {
            return;
        }

        const destination =
            CONFIG.venueLat + "," + CONFIG.venueLng;

        const mapsURL =
            "https://www.google.com/maps/dir/?api=1" +
            "&destination=" +
            encodeURIComponent(destination) +
            "&travelmode=driving";

        window.location.assign(mapsURL);
    });
}


/* ---------------------------------------------------------
   17. PAGE VISIBILITY
--------------------------------------------------------- */

document.addEventListener("visibilitychange", function () {

    if (document.hidden) {

        pageActive = false;

        stopLocationTracking();

    } else {

        resumeLocationTracking();
    }
});


/* ---------------------------------------------------------
   18. PAGE RESTORE
--------------------------------------------------------- */

window.addEventListener("pageshow", function () {

    if (!arrived) {
        resumeLocationTracking();
    }
});


window.addEventListener("pagehide", function () {

    pageActive = false;

    stopLocationTracking();
});


/* ---------------------------------------------------------
   19. BROWSER FOCUS AND PERMISSION RECOVERY
--------------------------------------------------------- */

window.addEventListener("focus", function () {

    if (!arrived && !document.hidden) {
        checkLocationPermission();
    }
});


/* ---------------------------------------------------------
   20. START QRINNOVA
--------------------------------------------------------- */

if (validatePage()) {

    initializeExperience();

    if (pageActive) {
        checkLocationPermission();
    }

} else {

    // Do not display technical errors to customers.
    // Check HTML IDs and client configuration during testing.
}
