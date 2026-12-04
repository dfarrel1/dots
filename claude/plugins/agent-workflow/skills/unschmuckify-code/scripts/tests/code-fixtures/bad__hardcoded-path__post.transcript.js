const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');
const PROFILE = path.join(__dirname, 'chrome-profile');
const POST = '/Users/alice/Desktop/02-app/launch-campaign/posts/show-hn.md';
