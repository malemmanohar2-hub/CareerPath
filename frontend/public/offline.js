// The Retry button of offline.html. A separate file because the site's Content-Security-Policy only allows scripts from its own origin.
document.getElementById('retry').addEventListener('click', function () { window.location.reload() })
window.addEventListener('online', function () { window.location.reload() })
