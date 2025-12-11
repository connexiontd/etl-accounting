/**
 * SCREENSHOT UTILITIES WITH AUTOMATIC RESIZING
 * Prevents the 8000px limit error that blocks Claude Code
 */

const sharp = require('sharp');
const fs = require('fs');
const path = require('path');

class ScreenshotManager {
  constructor(maxDimension = 4000) {
    this.maxDimension = maxDimension; // Maximum width or height (well below 8000px limit)
    this.screenshotDir = '/tmp/etl-screenshots';

    // Create screenshots directory if it doesn't exist
    if (!fs.existsSync(this.screenshotDir)) {
      fs.mkdirSync(this.screenshotDir, { recursive: true });
    }
  }

  /**
   * Capture screenshot and automatically resize if needed
   * @param {Page} page - Puppeteer page object
   * @param {string} filename - Name for the screenshot file
   * @param {Object} options - Screenshot options
   * @returns {Promise<string>} Path to the resized screenshot
   */
  async captureAndResize(page, filename, options = {}) {
    try {
      const tempPath = path.join(this.screenshotDir, `temp_${filename}`);
      const finalPath = path.join(this.screenshotDir, filename);

      // Capture screenshot
      await page.screenshot({
        path: tempPath,
        fullPage: options.fullPage !== false, // Default to true
        type: 'png',
        ...options
      });

      // Get image metadata
      const metadata = await sharp(tempPath).metadata();
      const { width, height } = metadata;

      console.log(`    📸 Original: ${width}x${height}px`);

      // Check if resizing is needed
      if (width > this.maxDimension || height > this.maxDimension) {
        // Calculate new dimensions maintaining aspect ratio
        let newWidth = width;
        let newHeight = height;

        if (width > height) {
          newWidth = this.maxDimension;
          newHeight = Math.round((height * this.maxDimension) / width);
        } else {
          newHeight = this.maxDimension;
          newWidth = Math.round((width * this.maxDimension) / height);
        }

        console.log(`    🔄 Resizing to: ${newWidth}x${newHeight}px`);

        // Resize the image
        await sharp(tempPath)
          .resize(newWidth, newHeight, {
            fit: 'inside',
            withoutEnlargement: true
          })
          .toFile(finalPath);

        // Delete temp file
        fs.unlinkSync(tempPath);

        console.log(`    ✅ Saved: ${finalPath}`);
      } else {
        // No resizing needed, just rename
        fs.renameSync(tempPath, finalPath);
        console.log(`    ✅ Saved (no resize needed): ${finalPath}`);
      }

      return finalPath;

    } catch (error) {
      console.error(`    ❌ Screenshot error: ${error.message}`);
      throw error;
    }
  }

  /**
   * Capture multiple screenshots with automatic resizing
   * @param {Page} page - Puppeteer page object
   * @param {Array<{name: string, selector?: string}>} captures - Array of capture configs
   */
  async captureMultiple(page, captures) {
    const results = [];

    for (const capture of captures) {
      try {
        console.log(`  📸 Capturing: ${capture.name}`);

        if (capture.selector) {
          // Scroll element into view
          await page.evaluate((selector) => {
            const element = document.querySelector(selector);
            if (element) {
              element.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
          }, capture.selector);

          await new Promise(resolve => setTimeout(resolve, 500));

          // Capture element screenshot
          const element = await page.$(capture.selector);
          if (element) {
            const tempPath = path.join(this.screenshotDir, `temp_${capture.name}`);
            const finalPath = path.join(this.screenshotDir, capture.name);

            await element.screenshot({ path: tempPath });

            // Resize if needed
            const metadata = await sharp(tempPath).metadata();
            if (metadata.width > this.maxDimension || metadata.height > this.maxDimension) {
              await sharp(tempPath)
                .resize(this.maxDimension, this.maxDimension, { fit: 'inside' })
                .toFile(finalPath);
              fs.unlinkSync(tempPath);
            } else {
              fs.renameSync(tempPath, finalPath);
            }

            results.push({ name: capture.name, path: finalPath, success: true });
            console.log(`    ✅ ${capture.name}`);
          } else {
            console.log(`    ⚠️  Element not found: ${capture.selector}`);
            results.push({ name: capture.name, success: false, error: 'Element not found' });
          }
        } else {
          // Full page screenshot
          const screenshotPath = await this.captureAndResize(page, capture.name, {
            fullPage: capture.fullPage !== false
          });
          results.push({ name: capture.name, path: screenshotPath, success: true });
        }

      } catch (error) {
        console.error(`    ❌ Failed to capture ${capture.name}: ${error.message}`);
        results.push({ name: capture.name, success: false, error: error.message });
      }
    }

    return results;
  }

  /**
   * Get all screenshot paths
   */
  getAllScreenshots() {
    return fs.readdirSync(this.screenshotDir)
      .filter(file => file.endsWith('.png') && !file.startsWith('temp_'))
      .map(file => path.join(this.screenshotDir, file));
  }

  /**
   * Clean up all screenshots
   */
  cleanup() {
    const files = fs.readdirSync(this.screenshotDir);
    for (const file of files) {
      fs.unlinkSync(path.join(this.screenshotDir, file));
    }
    console.log('🧹 Cleaned up all screenshots');
  }
}

module.exports = ScreenshotManager;
