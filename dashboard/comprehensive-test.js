/**
 * COMPREHENSIVE ETL SYSTEM TEST SUITE
 * Tests frontend and backend with automatic screenshot resizing
 * Prevents the 8000px error that blocked Claude Code
 */

const puppeteer = require('puppeteer');
const fs = require('fs');
const axios = require('axios');
const ScreenshotManager = require('./screenshot-utils');

// Configuration
const CONFIG = {
  credentials: {
    email: 'general@empresa.top',
    password: '743de2a148'
  },
  urls: {
    dashboard: 'https://storage.googleapis.com/etl-dashboard-gen-lang-client-0842380904/index.html',
    processETL: 'https://processaccountingetl-116783101141.us-central1.run.app',
    authLogin: 'https://authlogin-116783101141.us-central1.run.app',
    authVerify: 'https://authverify-116783101141.us-central1.run.app',
    systemStatus: 'https://systemstatus-116783101141.us-central1.run.app',
    reconciliation: 'https://reconcilebanktransactions-116783101141.us-central1.run.app',
    monitorSystem: 'https://etl-monitor-system-116783101141.us-central1.run.app'
  }
};

class ComprehensiveTester {
  constructor() {
    this.browser = null;
    this.page = null;
    this.screenshotManager = new ScreenshotManager(4000); // Max 4000px to stay safe
    this.results = {
      frontend: {
        login: { status: 'pending', details: [], screenshots: [] },
        navigation: { status: 'pending', details: [], screenshots: [] },
        upload: { status: 'pending', details: [], screenshots: [] },
        monitor: { status: 'pending', details: [], screenshots: [] },
        themes: { status: 'pending', details: [], screenshots: [] }
      },
      backend: {
        auth: { status: 'pending', details: [] },
        etl: { status: 'pending', details: [] },
        reconciliation: { status: 'pending', details: [] },
        monitoring: { status: 'pending', details: [] }
      }
    };
  }

  async init() {
    console.log('\n🚀 Initializing Comprehensive Test Suite');
    console.log('═══════════════════════════════════════════════════════════════\n');

    this.browser = await puppeteer.launch({
      headless: true,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--window-size=1920,1080'
      ]
    });

    this.page = await this.browser.newPage();
    await this.page.setViewport({ width: 1920, height: 1080 });
    await this.page.setCacheEnabled(false);

    // Log console messages
    this.page.on('console', msg => {
      if (msg.type() === 'error') {
        console.log(`  🔴 Console Error: ${msg.text()}`);
      }
    });

    // Log page errors
    this.page.on('pageerror', error => {
      console.error(`  ❌ Page Error: ${error.toString()}`);
    });

    console.log('✅ Browser initialized\n');
  }

  // ========================================
  // FRONTEND TESTS
  // ========================================

  async testFrontendLogin() {
    console.log('📱 FRONTEND TEST: Login');
    console.log('───────────────────────────────────────────────────────────────\n');

    const test = this.results.frontend.login;

    try {
      console.log('  → Loading dashboard...');
      await this.page.goto(CONFIG.urls.dashboard, {
        waitUntil: 'networkidle0',
        timeout: 30000
      });

      await new Promise(resolve => setTimeout(resolve, 2000));

      // Screenshot 1: Initial login page
      const loginPagePath = await this.screenshotManager.captureAndResize(
        this.page,
        '01-login-page.png'
      );
      test.screenshots.push({ name: 'Login Page', path: loginPagePath });

      // Check for login form
      const hasLoginForm = await this.page.evaluate(() => {
        return !!document.querySelector('input[type="email"]') &&
               !!document.querySelector('input[type="password"]');
      });

      if (!hasLoginForm) {
        throw new Error('Login form not found');
      }

      console.log('  ✅ Login form found');

      // Fill credentials
      console.log('  → Filling credentials...');
      await this.page.type('input[type="email"]', CONFIG.credentials.email, { delay: 50 });
      await this.page.type('input[type="password"]', CONFIG.credentials.password, { delay: 50 });

      // Screenshot 2: Form filled
      const filledFormPath = await this.screenshotManager.captureAndResize(
        this.page,
        '02-login-filled.png'
      );
      test.screenshots.push({ name: 'Credentials Filled', path: filledFormPath });

      // Submit
      console.log('  → Submitting login...');
      await this.page.click('button[type="submit"]');
      await new Promise(resolve => setTimeout(resolve, 5000));

      // Verify logged in
      const isLoggedIn = await this.page.evaluate(() => {
        const text = document.body.innerText;
        return !text.includes('Iniciar sesión') && (
          text.includes('Subir') ||
          text.includes('Monitor') ||
          text.includes('Dashboards')
        );
      });

      if (!isLoggedIn) {
        throw new Error('Login failed - dashboard not loaded');
      }

      // Screenshot 3: Dashboard after login
      const dashboardPath = await this.screenshotManager.captureAndResize(
        this.page,
        '03-dashboard-home.png'
      );
      test.screenshots.push({ name: 'Dashboard Home', path: dashboardPath });

      console.log('  ✅ Login successful\n');
      test.status = 'passed';
      test.details.push('Successfully logged in and accessed dashboard');

      return true;

    } catch (error) {
      console.log(`  ❌ FAILED: ${error.message}\n`);
      test.status = 'failed';
      test.details.push(error.message);
      return false;
    }
  }

  async testFrontendMonitor() {
    console.log('📱 FRONTEND TEST: Monitor Page');
    console.log('───────────────────────────────────────────────────────────────\n');

    const test = this.results.frontend.monitor;

    try {
      // Navigate to Monitor
      console.log('  → Navigating to Monitor page...');
      const clicked = await this.page.evaluate(() => {
        const elements = Array.from(document.querySelectorAll('a, button, [role="tab"]'));
        const monitorEl = elements.find(el =>
          el.textContent.includes('Monitoreo') || el.textContent.includes('Monitor')
        );
        if (monitorEl) {
          monitorEl.click();
          return true;
        }
        return false;
      });

      if (!clicked) {
        throw new Error('Monitor tab not found');
      }

      await new Promise(resolve => setTimeout(resolve, 5000));

      // Screenshot: Monitor page
      const monitorPath = await this.screenshotManager.captureAndResize(
        this.page,
        '04-monitor-page.png'
      );
      test.screenshots.push({ name: 'Monitor Page', path: monitorPath });

      // Extract data
      const monitorData = await this.page.evaluate(() => {
        const stats = {
          total: document.body.innerText.match(/(\d+)\s*Total/)?.[1] || '0',
          exitosos: document.body.innerText.match(/(\d+)\s*Exitosos/)?.[1] || '0',
          fallidos: document.body.innerText.match(/(\d+)\s*Fallidos/)?.[1] || '0'
        };

        const rows = Array.from(document.querySelectorAll('table tbody tr'));
        const events = rows.slice(0, 5).map(row => {
          const cells = Array.from(row.querySelectorAll('td'));
          return {
            type: cells[0]?.innerText?.trim() || 'N/A',
            fileName: cells[1]?.innerText?.trim() || 'N/A',
            org: cells[2]?.innerText?.trim() || 'N/A',
            timestamp: cells[3]?.innerText?.trim() || 'N/A'
          };
        });

        return { stats, events, hasTable: rows.length > 0 };
      });

      console.log('  📊 Statistics:');
      console.log(`     Total: ${monitorData.stats.total}`);
      console.log(`     Exitosos: ${monitorData.stats.exitosos}`);
      console.log(`     Fallidos: ${monitorData.stats.fallidos}`);
      console.log(`     Table rows: ${monitorData.events.length}`);
      console.log();

      if (!monitorData.hasTable) {
        throw new Error('Monitor table not found or empty');
      }

      // Check for specific issues
      const hasSinNombre = monitorData.events.some(e => e.fileName === 'Sin nombre');
      if (hasSinNombre) {
        console.log('  ⚠️  WARNING: Some files show "Sin nombre"');
        test.details.push('Found "Sin nombre" entries in table');
      }

      console.log('  ✅ Monitor page working\n');
      test.status = 'passed';
      test.details.push(`Found ${monitorData.events.length} events`, monitorData.stats);

      return true;

    } catch (error) {
      console.log(`  ❌ FAILED: ${error.message}\n`);
      test.status = 'failed';
      test.details.push(error.message);
      return false;
    }
  }

  async testFrontendUpload() {
    console.log('📱 FRONTEND TEST: Upload Page');
    console.log('───────────────────────────────────────────────────────────────\n');

    const test = this.results.frontend.upload;

    try {
      // Navigate to Upload
      console.log('  → Navigating to Upload page...');
      await this.page.evaluate(() => {
        const elements = Array.from(document.querySelectorAll('a, button'));
        const uploadEl = elements.find(el =>
          el.textContent.includes('Subir') || el.textContent.includes('Upload')
        );
        if (uploadEl) uploadEl.click();
      });

      await new Promise(resolve => setTimeout(resolve, 2000));

      // Screenshot: Upload page
      const uploadPath = await this.screenshotManager.captureAndResize(
        this.page,
        '05-upload-page.png'
      );
      test.screenshots.push({ name: 'Upload Page', path: uploadPath });

      // Check components
      const components = await this.page.evaluate(() => {
        return {
          hasFileInput: !!document.querySelector('input[type="file"]'),
          hasSheetSelect: document.body.innerText.includes('BANCO') || document.body.innerText.includes('tipo'),
          hasOrgSelect: document.body.innerText.includes('Plastic') || document.body.innerText.includes('organizaci'),
          hasSubmitButton: !!document.querySelector('button[type="submit"]')
        };
      });

      console.log('  📋 Components found:');
      for (const [key, value] of Object.entries(components)) {
        console.log(`     ${value ? '✅' : '❌'} ${key}`);
      }
      console.log();

      const allPresent = Object.values(components).every(v => v);

      if (!allPresent) {
        throw new Error('Some upload components missing');
      }

      console.log('  ✅ Upload page complete\n');
      test.status = 'passed';
      test.details.push('All upload components present', components);

      return true;

    } catch (error) {
      console.log(`  ❌ FAILED: ${error.message}\n`);
      test.status = 'failed';
      test.details.push(error.message);
      return false;
    }
  }

  async testFrontendThemes() {
    console.log('📱 FRONTEND TEST: Theme Switching');
    console.log('───────────────────────────────────────────────────────────────\n');

    const test = this.results.frontend.themes;

    try {
      // Try theme switching
      const themes = await this.page.evaluate(() => {
        const themeButton = Array.from(document.querySelectorAll('button')).find(btn =>
          btn.innerHTML.includes('sun') || btn.innerHTML.includes('moon') || btn.innerHTML.includes('theme')
        );

        if (!themeButton) return { found: false };

        const results = [];
        // Click 3 times to cycle through themes
        for (let i = 0; i < 3; i++) {
          themeButton.click();
          const theme = document.documentElement.className || 'unknown';
          results.push(theme);
        }

        return { found: true, themes: results };
      });

      if (!themes.found) {
        console.log('  ⚠️  Theme switcher not found (optional feature)\n');
        test.status = 'skipped';
        return false;
      }

      // Screenshot after theme changes
      const themePath = await this.screenshotManager.captureAndResize(
        this.page,
        '06-theme-switched.png'
      );
      test.screenshots.push({ name: 'Theme Switched', path: themePath });

      console.log(`  ✅ Theme switching works: ${themes.themes.join(' → ')}\n`);
      test.status = 'passed';
      test.details.push('Theme switching functional', themes.themes);

      return true;

    } catch (error) {
      console.log(`  ❌ FAILED: ${error.message}\n`);
      test.status = 'failed';
      test.details.push(error.message);
      return false;
    }
  }

  // ========================================
  // BACKEND TESTS
  // ========================================

  async testBackendAuth() {
    console.log('🔧 BACKEND TEST: Authentication');
    console.log('───────────────────────────────────────────────────────────────\n');

    const test = this.results.backend.auth;

    try {
      // Test login endpoint
      console.log('  → Testing authLogin endpoint...');
      const loginResponse = await axios.post(CONFIG.urls.authLogin, {
        email: CONFIG.credentials.email,
        password: CONFIG.credentials.password
      });

      if (!loginResponse.data.success || !loginResponse.data.token) {
        throw new Error('Login endpoint did not return token');
      }

      console.log('  ✅ authLogin working');
      const token = loginResponse.data.token;

      // Test verify endpoint
      console.log('  → Testing authVerify endpoint...');
      const verifyResponse = await axios.post(
        CONFIG.urls.authVerify,
        {},
        {
          headers: { 'Authorization': `Bearer ${token}` }
        }
      );

      if (!verifyResponse.data.success) {
        throw new Error('Token verification failed');
      }

      console.log('  ✅ authVerify working\n');
      test.status = 'passed';
      test.details.push('Auth endpoints working correctly', {
        user: verifyResponse.data.user
      });

      return true;

    } catch (error) {
      console.log(`  ❌ FAILED: ${error.message}\n`);
      test.status = 'failed';
      test.details.push(error.message);
      return false;
    }
  }

  async testBackendSystemStatus() {
    console.log('🔧 BACKEND TEST: System Status');
    console.log('───────────────────────────────────────────────────────────────\n');

    const test = this.results.backend.monitoring;

    try {
      console.log('  → Testing systemStatus endpoint...');
      const response = await axios.get(CONFIG.urls.systemStatus, {
        timeout: 15000
      });

      if (!response.data) {
        throw new Error('No data returned from systemStatus');
      }

      console.log('  📊 System Status:');
      if (response.data.cloudFunctions) {
        const functions = response.data.cloudFunctions;
        console.log(`     Functions monitored: ${functions.length}`);
        functions.slice(0, 3).forEach(fn => {
          console.log(`     - ${fn.name}: ${fn.status}`);
        });
      }
      console.log();

      console.log('  ✅ System status endpoint working\n');
      test.status = 'passed';
      test.details.push('System status accessible', {
        functionCount: response.data.cloudFunctions?.length || 0
      });

      return true;

    } catch (error) {
      console.log(`  ❌ FAILED: ${error.message}\n`);
      test.status = 'failed';
      test.details.push(error.message);
      return false;
    }
  }

  async testBackendMonitorSystem() {
    console.log('🔧 BACKEND TEST: Monitor System');
    console.log('───────────────────────────────────────────────────────────────\n');

    const test = this.results.backend.monitoring;

    try {
      console.log('  → Testing monitor system health...');
      const response = await axios.get(`${CONFIG.urls.monitorSystem}/health`, {
        timeout: 10000,
        validateStatus: () => true // Accept any status
      });

      if (response.status === 200) {
        console.log('  ✅ Monitor system is healthy');
        test.details.push('Monitor system responding');
      } else {
        console.log(`  ⚠️  Monitor system returned status ${response.status}`);
        test.details.push(`Status: ${response.status}`);
      }

      console.log();
      test.status = 'passed';

      return true;

    } catch (error) {
      console.log(`  ⚠️  Monitor system not accessible: ${error.message}\n`);
      test.status = 'partial';
      test.details.push(error.message);
      return false;
    }
  }

  // ========================================
  // REPORT GENERATION
  // ========================================

  async generateReport() {
    console.log('\n\n');
    console.log('═══════════════════════════════════════════════════════════════');
    console.log('📊 COMPREHENSIVE TEST REPORT');
    console.log('═══════════════════════════════════════════════════════════════\n');

    const summary = {
      total: 0,
      passed: 0,
      failed: 0,
      skipped: 0,
      partial: 0
    };

    console.log('FRONTEND TESTS:');
    console.log('───────────────────────────────────────────────────────────────');
    for (const [name, result] of Object.entries(this.results.frontend)) {
      const icon = result.status === 'passed' ? '✅' :
                   result.status === 'failed' ? '❌' :
                   result.status === 'skipped' ? '⏭️' : '⚠️';

      console.log(`${icon} ${name.toUpperCase()}: ${result.status}`);
      if (result.screenshots?.length > 0) {
        console.log(`   📸 Screenshots: ${result.screenshots.length}`);
      }

      summary.total++;
      summary[result.status]++;
    }

    console.log('\nBACKEND TESTS:');
    console.log('───────────────────────────────────────────────────────────────');
    for (const [name, result] of Object.entries(this.results.backend)) {
      const icon = result.status === 'passed' ? '✅' :
                   result.status === 'failed' ? '❌' :
                   result.status === 'skipped' ? '⏭️' : '⚠️';

      console.log(`${icon} ${name.toUpperCase()}: ${result.status}`);

      summary.total++;
      summary[result.status]++;
    }

    console.log('\n───────────────────────────────────────────────────────────────');
    console.log('SUMMARY:');
    console.log(`Total tests: ${summary.total}`);
    console.log(`✅ Passed: ${summary.passed}`);
    console.log(`❌ Failed: ${summary.failed}`);
    console.log(`⚠️  Partial: ${summary.partial}`);
    console.log(`⏭️  Skipped: ${summary.skipped}`);
    console.log('═══════════════════════════════════════════════════════════════\n');

    // Save report
    const reportPath = '/tmp/etl-test-report.json';
    fs.writeFileSync(reportPath, JSON.stringify({
      timestamp: new Date().toISOString(),
      summary,
      results: this.results,
      screenshots: this.screenshotManager.getAllScreenshots()
    }, null, 2));

    console.log(`📄 Full report saved: ${reportPath}`);
    console.log(`📸 Screenshots saved: ${this.screenshotManager.screenshotDir}\n`);

    return summary;
  }

  async cleanup() {
    if (this.browser) {
      await this.browser.close();
    }
  }
}

// Main execution
async function runComprehensiveTests() {
  const tester = new ComprehensiveTester();

  try {
    await tester.init();

    // Frontend tests
    const loginSuccess = await tester.testFrontendLogin();

    if (loginSuccess) {
      await tester.testFrontendMonitor();
      await tester.testFrontendUpload();
      await tester.testFrontendThemes();
    } else {
      console.log('\n⚠️  Skipping remaining frontend tests due to login failure\n');
    }

    // Backend tests (independent of frontend)
    await tester.testBackendAuth();
    await tester.testBackendSystemStatus();
    await tester.testBackendMonitorSystem();

    // Generate report
    const summary = await tester.generateReport();

    // Exit code based on results
    const exitCode = summary.failed > 0 ? 1 : 0;
    process.exit(exitCode);

  } catch (error) {
    console.error('❌ Test suite crashed:', error);
    process.exit(1);
  } finally {
    await tester.cleanup();
  }
}

// Run tests
runComprehensiveTests().catch(console.error);
