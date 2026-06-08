// When popup opens, read the stored count
chrome.storage.local.get(['totalBlocked'], (result) => {
  document.getElementById('count').textContent = result.totalBlocked || 0;
});
// Existing code — keep this
chrome.storage.local.get(['totalBlocked'], (result) => {
  document.getElementById('count').textContent = result.totalBlocked || 0;
});
// Read stored count
chrome.storage.local.get(['totalBlocked'], (result) => {
  document.getElementById('count').textContent = result.totalBlocked || 0;
});

// Attach click handler here instead of inline HTML
document.getElementById('reportBtn').addEventListener('click', reportAd);

// Report Ad function
function reportAd() {
  const btn = document.getElementById('reportBtn');
  btn.textContent = '⏳ Reporting...';
  btn.disabled = true;

  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const pageUrl = tabs[0].url;

    fetch('http://localhost:8000/report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: pageUrl, is_ad: true })
    })
    .then(r => r.json())
    .then(() => {
      btn.textContent = '✅ Reported!';
      setTimeout(() => {
        btn.textContent = '🚩 Report Ad';
        btn.disabled = false;
      }, 2000);
    })
    .catch(() => {
      btn.textContent = '❌ Failed';
      setTimeout(() => {
        btn.textContent = '🚩 Report Ad';
        btn.disabled = false;
      }, 2000);
    });
  });
}
// ADD THIS below the existing code
function reportAd() {
  const btn = document.getElementById('reportBtn');
  btn.textContent = '⏳ Reporting...';
  btn.disabled = true;

  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const pageUrl = tabs[0].url;

    fetch('http://localhost:8000/report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: pageUrl, is_ad: true })
    })
    .then(r => r.json())
    .then(() => {
      btn.textContent = '✅ Reported!';
      // Reset button after 2 seconds
      setTimeout(() => {
        btn.textContent = '🚩 Report Ad';
        btn.disabled = false;
      }, 2000);
    })
    .catch(() => {
      btn.textContent = '❌ Failed';
      setTimeout(() => {
        btn.textContent = '🚩 Report Ad';
        btn.disabled = false;
      }, 2000);
    });
  });
}