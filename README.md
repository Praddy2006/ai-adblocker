# 🛡️ AI Ad Blocker — Chrome Extension

A production-grade Chrome extension that blocks ads using three simultaneous layers — network interception, DOM manipulation, and a machine learning classifier.

**Test score: 80/133 on standardised ad blocker test**  
*(uBlock Origin scores 95/133 for reference)*

---

## How It Works

```
Browser Request
      ↓
Layer 1: Network Blocking (declarativeNetRequest)
         4,500 rules from EasyList + EasyPrivacy
         Blocks at network level — ad never downloads
      ↓
Layer 2: DOM Hiding (content.js + MutationObserver)
         3,000 CSS selectors injected into every page
         Handles dynamic SPAs and YouTube video ads
      ↓
Layer 3: AI Classifier (Random Forest → FastAPI)
         Unknown trackers classified by URL pattern
         0.93 confidence on Google Ad networks
```

---

## Tech Stack

| Component | Technology |
|---|---|
| Extension | Chrome Manifest V3, JavaScript |
| Network blocking | declarativeNetRequest API |
| Filter lists | EasyList + EasyPrivacy (108,000+ rules) |
| AI model | scikit-learn Random Forest |
| Backend | Python FastAPI |
| Feature extraction | URL pattern analysis (17 features) |

---

## Results

| Phase | Score | What was added |
|---|---|---|
| Basic extension | 29/133 | 8 hardcoded rules |
| EasyList integration | 54/133 | 108,000 rules, scoring system |
| Scoring fixed | 71/133 | Two-bucket priority sort |
| AI layer added | 72/133 | Random Forest classifier |
| Domain expansion | 80/133 | HIGH_VALUE_DOMAINS expanded |

---

## Setup

### Chrome Extension
1. Clone this repo
2. Open Chrome → `chrome://extensions`
3. Enable Developer mode
4. Click **Load unpacked** → select `AD-BLOCKER` folder

### AI Backend
1. `cd adblocker-backend`
2. `pip install -r requirements.txt`
3. Train model using [this Colab notebook](https://colab.research.google.com/drive/1P8ZVnda3gQygzNQ4FDO7cP_GW-YsFPr5?usp=sharing)
4. Place downloaded `ad_classifier.joblib` in `adblocker-backend/`
5. `uvicorn main:app --host 0.0.0.0 --port 8000`

> **Note:** Extension works without the backend (Layers 1 + 2 still active).  
> Layer 3 AI classification requires the backend running locally.

---

## Key Technical Decisions

**Why declarativeNetRequest over webRequest?**  
Runs at native C++ speed before JavaScript sees the request. Matching 4,500 rules takes microseconds, not milliseconds.

**Why Random Forest over deep learning?**  
Fast inference (~5ms), small model size (~1.5MB), interpretable feature importance for debugging. No GPU required.

**Why chunk-based EasyList parsing?**  
90,000+ lines processed naively causes call stack overflow in the service worker. Chunking into 5,000-line batches with async yields between them prevents this.

**Why WeakSet for ad counting?**  
Holds weak references to DOM nodes — automatically cleaned up when elements are removed. Prevents memory leaks in long sessions.

---

## Project Structure

```
├── AD-BLOCKER/
│   ├── manifest.json       # Extension config, permissions
│   ├── background.js       # Service worker, EasyList fetch + parse
│   ├── content.js          # DOM injection, AI classifier, YouTube skip
│   ├── popup.html          # Extension popup UI
│   ├── popup.js            # Popup logic, Report Ad button
│   ├── popup.css           # Popup styling
│   └── rules.json          # Static fallback rules
│
└── adblocker-backend/
    ├── main.py             # FastAPI server, /classify + /report endpoints
    └── requirements.txt    # Python dependencies
```