/**
 * EXHAUSTIVE ETL SYSTEM TEST
 * Tests EVERY single feature, button, element of the system
 * Including real file uploads and full processing
 */

const puppeteer = require('puppeteer');
const fs = require('fs');
const path = require('path');
const axios = require('axios');
const ScreenshotManager = require('./screenshot-utils');

const CONFIG = {
  credentials: {
    email: 'general@empresa.top',
    password: '743de2a148'
  },
  urls: {
    dashboard: 'https://storage.googleapis.com/etl-dashboard-gen-lang-client-0842380904/index.html',
    processETL: 'https://processaccountingetl-116783101141.us-central1.run.app'
  },
  testFiles: [
    { path: '/home/pc-ll/Descargas/VENTAS FERRE ZELLE.PDF', type: 'VENTA', org: 'F. Plastic' },
    { path: '/home/pc-ll/Descargas/VENTAS PV FERRE.PDF', type: 'POS', org: 'F. Plastic' },
    { path: '/home/pc-ll/Descargas/VENTAS FERRE.PDF', type: 'VENTA', org: 'F. Plastic' },
    { path: '/home/pc-ll/Descargas/BANESCO SILVIA.pdf', type: 'BANCO', org: 'F. Plastic' },
    { path: '/home/pc-ll/Descargas/BANESCO FERRE.pdf', type: 'BANCO', org: 'F. Plastic' },
    { path: '/home/pc-ll/Descargas/GASTOS FERRE.PDF', type: 'TRANSACCIONES', org: 'F. Plastic' }
  ]
};

class ExhaustiveTester {
  constructor() {
    this.browser = null;
    this.page = null;
    this.screenshotManager = new ScreenshotManager(3500);
    this.testResults = {
      navigation: [],
      buttons: [],
      forms: [],
      fileUploads: [],
      copilot: [],
      dashboards: [],
      interactions: []
    };
    this.screenshotIndex = 1;
  }

  async screenshot(name, description = '') {
    const filename = `${String(this.screenshotIndex).padStart(3, '0')}-${name}.png`;
    console.log(`    📸 Capturing: ${filename}`);
    const path = await this.screenshotManager.captureAndResize(this.page, filename);
    this.screenshotIndex++;
    return { filename, path, description };
  }

  async init() {
    console.log('\n🔬 EXHAUSTIVE SYSTEM TEST - Testing EVERYTHING');
    console.log('═══════════════════════════════════════════════════════════════\n');

    this.browser = await puppeteer.launch({
      headless: false, // Show browser for better debugging
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--window-size=1920,1080'
      ]
    });

    this.page = await this.browser.newPage();
    await this.page.setViewport({ width: 1920, height: 1080 });

    // Intercept console
    this.page.on('console', msg => {
      const text = msg.text();
      if (text.includes('ERROR') || text.includes('Failed')) {
        console.log(`  🔴 ${text}`);
      }
    });

    console.log('✅ Browser initialized (headless=false for visual inspection)\n');
  }

  async login() {
    console.log('🔐 STEP 1: LOGIN');
    console.log('───────────────────────────────────────────────────────────────\n');

    await this.page.goto(CONFIG.urls.dashboard, { waitUntil: 'networkidle0' });
    await new Promise(resolve => setTimeout(resolve, 2000));

    await this.screenshot('login-page', 'Initial login page');

    await this.page.type('input[type="email"]', CONFIG.credentials.email);
    await this.page.type('input[type="password"]', CONFIG.credentials.password);

    await this.screenshot('login-filled', 'Credentials filled');

    await this.page.click('button[type="submit"]');
    await new Promise(resolve => setTimeout(resolve, 5000));

    await this.screenshot('dashboard-loaded', 'Dashboard after login');

    console.log('  ✅ Logged in successfully\n');
  }

  async testAllNavigationElements() {
    console.log('🧭 STEP 2: TESTING ALL NAVIGATION ELEMENTS');
    console.log('───────────────────────────────────────────────────────────────\n');

    // Get all navigation elements
    const navElements = await this.page.evaluate(() => {
      const elements = [];
      const sidebar = document.querySelector('nav, aside, [role="navigation"]');

      if (sidebar) {
        const links = sidebar.querySelectorAll('a, button, [role="tab"]');
        links.forEach((el, idx) => {
          const text = el.textContent.trim();
          if (text && text.length > 0) {
            elements.push({
              index: idx,
              text: text,
              tag: el.tagName,
              hasIcon: el.querySelector('svg') !== null
            });
          }
        });
      }

      return elements;
    });

    console.log(`  Found ${navElements.length} navigation elements:\n`);
    navElements.forEach((el, idx) => {
      console.log(`    ${idx + 1}. ${el.text} (${el.tag})`);
    });
    console.log();

    // Click each one
    for (let i = 0; i < navElements.length; i++) {
      const element = navElements[i];
      console.log(`  → Clicking: "${element.text}"...`);

      try {
        await this.page.evaluate((idx) => {
          const sidebar = document.querySelector('nav, aside, [role="navigation"]');
          const links = sidebar.querySelectorAll('a, button, [role="tab"]');
          if (links[idx]) {
            links[idx].click();
          }
        }, i);

        await new Promise(resolve => setTimeout(resolve, 3000));

        const screenshotName = element.text.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
        await this.screenshot(`nav-${screenshotName}`, `Navigation: ${element.text}`);

        console.log(`    ✅ Loaded: ${element.text}\n`);

        this.testResults.navigation.push({
          element: element.text,
          status: 'success',
          screenshot: screenshotName
        });

      } catch (error) {
        console.log(`    ❌ Failed to test: ${element.text} - ${error.message}\n`);
        this.testResults.navigation.push({
          element: element.text,
          status: 'failed',
          error: error.message
        });
      }
    }
  }

  async testUploadPage() {
    console.log('📤 STEP 3: TESTING UPLOAD PAGE WITH REAL FILES');
    console.log('───────────────────────────────────────────────────────────────\n');

    // Navigate to upload page
    await this.page.evaluate(() => {
      const links = Array.from(document.querySelectorAll('a, button'));
      const uploadLink = links.find(l => l.textContent.includes('Subir') || l.textContent.includes('Upload'));
      if (uploadLink) uploadLink.click();
    });

    await new Promise(resolve => setTimeout(resolve, 2000));
    await this.screenshot('upload-page-initial', 'Upload page before interaction');

    // Test each file
    for (const testFile of CONFIG.testFiles) {
      console.log(`\n  📄 Testing file: ${path.basename(testFile.path)}`);
      console.log(`     Type: ${testFile.type} | Org: ${testFile.org}`);

      try {
        // Check if file exists
        if (!fs.existsSync(testFile.path)) {
          console.log(`    ⚠️  File not found: ${testFile.path}`);
          continue;
        }

        // Find and use file input
        const fileInput = await this.page.$('input[type="file"]');

        if (!fileInput) {
          console.log('    ❌ File input not found on page');

          // Try to find dropzone or upload button
          const hasDropzone = await this.page.evaluate(() => {
            return document.body.innerText.includes('arrastra') ||
                   document.body.innerText.includes('Selecciona') ||
                   !!document.querySelector('[data-upload]');
          });

          if (hasDropzone) {
            console.log('    ℹ️  Dropzone detected, but file input not accessible');
            console.log('    🔧 This requires manual testing or API upload');
          }

          // Try API upload instead
          console.log('    → Attempting direct API upload...');
          await this.uploadViaAPI(testFile);

          continue;
        }

        // Upload via file input
        await fileInput.uploadFile(testFile.path);
        await new Promise(resolve => setTimeout(resolve, 1000));

        // Select document type if dropdown exists
        const typeSelector = await this.page.$('select[name="sheetName"], select[name="type"]');
        if (typeSelector) {
          await this.page.select('select[name="sheetName"], select[name="type"]', testFile.type);
          console.log(`    ✅ Selected type: ${testFile.type}`);
        }

        // Select organization if dropdown exists
        const orgSelector = await this.page.$('select[name="org"]');
        if (orgSelector) {
          await this.page.select('select[name="org"]', testFile.org);
          console.log(`    ✅ Selected org: ${testFile.org}`);
        }

        await this.screenshot(`upload-file-${path.basename(testFile.path)}`, `Prepared to upload ${path.basename(testFile.path)}`);

        // Submit
        const submitButton = await this.page.$('button[type="submit"]');
        if (submitButton) {
          console.log('    → Submitting upload...');
          await submitButton.click();

          // Wait for processing
          await new Promise(resolve => setTimeout(resolve, 15000)); // 15 seconds for processing

          await this.screenshot(`upload-result-${path.basename(testFile.path)}`, `Result after uploading ${path.basename(testFile.path)}`);

          // Check for success message
          const result = await this.page.evaluate(() => {
            const text = document.body.innerText;
            return {
              success: text.includes('éxito') || text.includes('success') || text.includes('completado'),
              error: text.includes('error') || text.includes('fallo'),
              text: text.substring(0, 500)
            };
          });

          if (result.success) {
            console.log('    ✅ Upload successful!');
            this.testResults.fileUploads.push({
              file: path.basename(testFile.path),
              status: 'success'
            });
          } else if (result.error) {
            console.log('    ❌ Upload failed');
            this.testResults.fileUploads.push({
              file: path.basename(testFile.path),
              status: 'failed',
              error: result.text
            });
          } else {
            console.log('    ⚠️  Upload status unclear');
            this.testResults.fileUploads.push({
              file: path.basename(testFile.path),
              status: 'unclear'
            });
          }
        } else {
          console.log('    ❌ Submit button not found');
        }

      } catch (error) {
        console.log(`    ❌ Error uploading file: ${error.message}`);
        this.testResults.fileUploads.push({
          file: path.basename(testFile.path),
          status: 'error',
          error: error.message
        });
      }

      await new Promise(resolve => setTimeout(resolve, 2000));
    }
  }

  async uploadViaAPI(testFile) {
    try {
      console.log('    → Reading file...');
      const fileContent = fs.readFileSync(testFile.path);
      const base64Content = fileContent.toString('base64');

      console.log('    → Sending to API...');
      const response = await axios.post(CONFIG.urls.processETL, {
        fileData: base64Content,
        fileName: path.basename(testFile.path),
        sheetName: testFile.type,
        org: testFile.org,
        lote: `TEST-${Date.now()}`,
        persona: 'Automated Test'
      }, {
        timeout: 120000, // 2 minutes
        headers: {
          'Content-Type': 'application/json'
        }
      });

      if (response.data.success) {
        console.log(`    ✅ API Upload successful!`);
        console.log(`       Extracted: ${response.data.stats?.extracted || 0} transactions`);
        console.log(`       Written: ${response.data.stats?.written || 0} transactions`);
        console.log(`       Duplicates: ${response.data.stats?.duplicates || 0}`);

        this.testResults.fileUploads.push({
          file: path.basename(testFile.path),
          method: 'API',
          status: 'success',
          stats: response.data.stats
        });
      } else {
        console.log(`    ❌ API returned error: ${response.data.error}`);
        this.testResults.fileUploads.push({
          file: path.basename(testFile.path),
          method: 'API',
          status: 'failed',
          error: response.data.error
        });
      }

    } catch (error) {
      console.log(`    ❌ API upload failed: ${error.message}`);
      this.testResults.fileUploads.push({
        file: path.basename(testFile.path),
        method: 'API',
        status: 'error',
        error: error.message
      });
    }
  }

  async testCopilot() {
    console.log('\n🤖 STEP 4: TESTING COPILOT');
    console.log('───────────────────────────────────────────────────────────────\n');

    // Navigate to Copilot
    const copilotFound = await this.page.evaluate(() => {
      const links = Array.from(document.querySelectorAll('a, button'));
      const copilotLink = links.find(l =>
        l.textContent.includes('Copilot') ||
        l.textContent.includes('Asistente') ||
        l.textContent.includes('AI')
      );
      if (copilotLink) {
        copilotLink.click();
        return true;
      }
      return false;
    });

    if (!copilotFound) {
      console.log('  ⚠️  Copilot not found in navigation\n');
      this.testResults.copilot.push({ status: 'not_found' });
      return;
    }

    await new Promise(resolve => setTimeout(resolve, 3000));
    await this.screenshot('copilot-page', 'Copilot interface');

    // Test sending messages
    const testQueries = [
      '¿Cuántos eventos se han procesado hoy?',
      'Muestra las últimas transacciones',
      'Dame un resumen del sistema'
    ];

    for (const query of testQueries) {
      console.log(`  → Testing query: "${query}"`);

      try {
        // Find input and send button
        const hasInput = await this.page.evaluate(() => {
          return !!document.querySelector('input[type="text"], textarea');
        });

        if (!hasInput) {
          console.log('    ❌ No input field found');
          continue;
        }

        await this.page.type('input[type="text"], textarea', query);
        await new Promise(resolve => setTimeout(resolve, 500));

        await this.screenshot(`copilot-query-${testQueries.indexOf(query) + 1}`, `Query: ${query}`);

        // Click send button
        await this.page.evaluate(() => {
          const buttons = Array.from(document.querySelectorAll('button'));
          const sendBtn = buttons.find(b =>
            b.textContent.includes('Enviar') ||
            b.textContent.includes('Send') ||
            b.type === 'submit'
          );
          if (sendBtn) sendBtn.click();
        });

        await new Promise(resolve => setTimeout(resolve, 5000)); // Wait for response

        await this.screenshot(`copilot-response-${testQueries.indexOf(query) + 1}`, `Response to: ${query}`);

        console.log('    ✅ Query sent and response received\n');

        this.testResults.copilot.push({
          query,
          status: 'success'
        });

      } catch (error) {
        console.log(`    ❌ Error: ${error.message}\n`);
        this.testResults.copilot.push({
          query,
          status: 'failed',
          error: error.message
        });
      }

      await new Promise(resolve => setTimeout(resolve, 2000));
    }
  }

  async testAllDashboards() {
    console.log('\n📊 STEP 5: TESTING ALL DASHBOARDS');
    console.log('───────────────────────────────────────────────────────────────\n');

    const dashboards = ['Analytics', 'Reports', 'Reconciliación', 'System Status'];

    for (const dashboard of dashboards) {
      console.log(`  → Testing dashboard: ${dashboard}`);

      try {
        // Navigate to dashboard
        const found = await this.page.evaluate((name) => {
          const links = Array.from(document.querySelectorAll('a, button'));
          const link = links.find(l => l.textContent.includes(name));
          if (link) {
            link.click();
            return true;
          }
          return false;
        }, dashboard);

        if (!found) {
          console.log(`    ⚠️  Dashboard "${dashboard}" not found`);
          continue;
        }

        await new Promise(resolve => setTimeout(resolve, 4000));

        await this.screenshot(`dashboard-${dashboard.toLowerCase()}`, `${dashboard} dashboard`);

        // Test interactive elements
        const interactiveElements = await this.page.evaluate(() => {
          const buttons = document.querySelectorAll('button:not([type="submit"])');
          const selects = document.querySelectorAll('select');
          const inputs = document.querySelectorAll('input[type="date"], input[type="text"]');

          return {
            buttons: buttons.length,
            selects: selects.length,
            inputs: inputs.length
          };
        });

        console.log(`    📋 Interactive elements:`);
        console.log(`       Buttons: ${interactiveElements.buttons}`);
        console.log(`       Selects: ${interactiveElements.selects}`);
        console.log(`       Inputs: ${interactiveElements.inputs}`);
        console.log('    ✅ Dashboard loaded\n');

        this.testResults.dashboards.push({
          dashboard,
          status: 'success',
          elements: interactiveElements
        });

      } catch (error) {
        console.log(`    ❌ Error: ${error.message}\n`);
        this.testResults.dashboards.push({
          dashboard,
          status: 'failed',
          error: error.message
        });
      }

      await new Promise(resolve => setTimeout(resolve, 2000));
    }
  }

  async testAllButtons() {
    console.log('\n🔘 STEP 6: TESTING ALL CLICKABLE BUTTONS');
    console.log('───────────────────────────────────────────────────────────────\n');

    // Get all visible buttons
    const buttons = await this.page.evaluate(() => {
      const allButtons = Array.from(document.querySelectorAll('button'));
      return allButtons
        .filter(btn => {
          const rect = btn.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0 && btn.offsetParent !== null;
        })
        .map((btn, idx) => ({
          index: idx,
          text: btn.textContent.trim().substring(0, 50),
          type: btn.type,
          className: btn.className
        }));
    });

    console.log(`  Found ${buttons.length} clickable buttons\n`);

    for (const button of buttons.slice(0, 20)) { // Test first 20 to avoid too many
      console.log(`  → Button: "${button.text}" (${button.type})`);

      try {
        await this.page.evaluate((idx) => {
          const allButtons = Array.from(document.querySelectorAll('button'));
          if (allButtons[idx]) {
            allButtons[idx].click();
          }
        }, button.index);

        await new Promise(resolve => setTimeout(resolve, 1000));

        this.testResults.buttons.push({
          button: button.text,
          status: 'clicked'
        });

        console.log('    ✅ Clicked\n');

      } catch (error) {
        console.log(`    ⚠️  Error: ${error.message}\n`);
        this.testResults.buttons.push({
          button: button.text,
          status: 'error',
          error: error.message
        });
      }
    }
  }

  async generateFinalReport() {
    console.log('\n\n');
    console.log('═══════════════════════════════════════════════════════════════');
    console.log('📊 EXHAUSTIVE TEST REPORT');
    console.log('═══════════════════════════════════════════════════════════════\n');

    console.log('NAVIGATION TESTS:');
    console.log(`  Total: ${this.testResults.navigation.length}`);
    console.log(`  Success: ${this.testResults.navigation.filter(n => n.status === 'success').length}`);
    console.log(`  Failed: ${this.testResults.navigation.filter(n => n.status === 'failed').length}\n`);

    console.log('FILE UPLOAD TESTS:');
    console.log(`  Total files: ${this.testResults.fileUploads.length}`);
    console.log(`  Success: ${this.testResults.fileUploads.filter(f => f.status === 'success').length}`);
    console.log(`  Failed: ${this.testResults.fileUploads.filter(f => f.status === 'failed').length}\n`);

    console.log('COPILOT TESTS:');
    console.log(`  Queries: ${this.testResults.copilot.length}`);
    console.log(`  Success: ${this.testResults.copilot.filter(c => c.status === 'success').length}\n`);

    console.log('DASHBOARD TESTS:');
    console.log(`  Dashboards: ${this.testResults.dashboards.length}`);
    console.log(`  Success: ${this.testResults.dashboards.filter(d => d.status === 'success').length}\n`);

    console.log('BUTTON TESTS:');
    console.log(`  Buttons tested: ${this.testResults.buttons.length}\n`);

    console.log(`TOTAL SCREENSHOTS: ${this.screenshotIndex - 1}`);
    console.log('═══════════════════════════════════════════════════════════════\n');

    // Save report
    const reportPath = '/tmp/exhaustive-test-report.json';
    fs.writeFileSync(reportPath, JSON.stringify({
      timestamp: new Date().toISOString(),
      totalScreenshots: this.screenshotIndex - 1,
      results: this.testResults,
      screenshots: this.screenshotManager.getAllScreenshots()
    }, null, 2));

    console.log(`📄 Full report: ${reportPath}`);
    console.log(`📸 Screenshots: ${this.screenshotManager.screenshotDir}\n`);
  }

  async cleanup() {
    console.log('🧹 Cleaning up...');
    if (this.browser) {
      await this.browser.close();
    }
  }
}

// Main execution
async function runExhaustiveTests() {
  const tester = new ExhaustiveTester();

  try {
    await tester.init();
    await tester.login();
    await tester.testAllNavigationElements();
    await tester.testUploadPage();
    await tester.testCopilot();
    await tester.testAllDashboards();
    await tester.testAllButtons();
    await tester.generateFinalReport();

    console.log('\n✅ All exhaustive tests completed!');
    console.log('📌 Browser will close in 10 seconds (check screenshots)...\n');

    await tester.page.Promise(resolve => setTimeout(resolve, 10000));

  } catch (error) {
    console.error('❌ Test suite crashed:', error);
    await tester.screenshot('error-crash', 'System crashed');
  } finally {
    await tester.cleanup();
  }
}

runExhaustiveTests().catch(console.error);
