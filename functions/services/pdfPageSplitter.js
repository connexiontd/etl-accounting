/**
 * Servicio para dividir PDFs en páginas individuales
 * Permite procesar PDFs grandes de forma eficiente (página por página)
 */

const { PDFDocument } = require('pdf-lib');
const logger = require('../utils/logger');

class PDFPageSplitter {
  /**
   * Divide un PDF en páginas individuales
   * @param {Buffer} pdfBuffer - Buffer del PDF completo
   * @param {string} fileName - Nombre del archivo original
   * @returns {Promise<Array>} Array de objetos con páginas individuales
   */
  async splitPDF(pdfBuffer, fileName) {
    try {
      logger.info('Iniciando división de PDF', {
        fileName,
        size: pdfBuffer.length
      });

      // Cargar el PDF
      const pdfDoc = await PDFDocument.load(pdfBuffer);
      const totalPages = pdfDoc.getPageCount();

      logger.info('PDF cargado', {
        totalPages,
        fileName
      });

      // Si solo tiene 1 página, retornar directamente
      if (totalPages === 1) {
        logger.info('PDF tiene solo 1 página, no es necesario dividir');
        return [{
          pageNumber: 1,
          totalPages: 1,
          buffer: pdfBuffer,
          fileName: fileName
        }];
      }

      // Dividir en páginas individuales
      const pages = [];

      for (let i = 0; i < totalPages; i++) {
        const pageNumber = i + 1;

        // Crear un nuevo documento PDF para esta página
        const singlePagePdf = await PDFDocument.create();

        // Copiar la página al nuevo documento
        const [copiedPage] = await singlePagePdf.copyPages(pdfDoc, [i]);
        singlePagePdf.addPage(copiedPage);

        // Convertir a buffer
        const pdfBytes = await singlePagePdf.save();
        const pageBuffer = Buffer.from(pdfBytes);

        pages.push({
          pageNumber,
          totalPages,
          buffer: pageBuffer,
          fileName: `${this.getFileNameWithoutExt(fileName)}_page_${pageNumber}.pdf`,
          originalFileName: fileName
        });

        logger.info(`Página ${pageNumber}/${totalPages} extraída`, {
          size: pageBuffer.length
        });
      }

      logger.success('PDF dividido exitosamente', {
        fileName,
        totalPages,
        pagesGenerated: pages.length
      });

      return pages;

    } catch (error) {
      logger.error('Error dividiendo PDF', error, { fileName });
      throw new Error(`Error dividiendo PDF: ${error.message}`);
    }
  }

  /**
   * Verifica si un buffer es un PDF válido
   * @param {Buffer} buffer
   * @returns {boolean}
   */
  isPDF(buffer) {
    try {
      if (buffer.length < 5) return false;
      const header = buffer.toString('utf8', 0, 5);
      return header === '%PDF-';
    } catch (error) {
      return false;
    }
  }

  /**
   * Obtiene el número de páginas de un PDF sin dividirlo
   * @param {Buffer} pdfBuffer
   * @returns {Promise<number>}
   */
  async getPageCount(pdfBuffer) {
    try {
      const pdfDoc = await PDFDocument.load(pdfBuffer);
      return pdfDoc.getPageCount();
    } catch (error) {
      logger.error('Error obteniendo número de páginas', error);
      throw error;
    }
  }

  /**
   * Extrae solo páginas específicas de un PDF
   * @param {Buffer} pdfBuffer
   * @param {Array<number>} pageNumbers - Números de página a extraer (1-indexed)
   * @returns {Promise<Array>}
   */
  async extractPages(pdfBuffer, pageNumbers, fileName) {
    try {
      const pdfDoc = await PDFDocument.load(pdfBuffer);
      const totalPages = pdfDoc.getPageCount();
      const pages = [];

      for (const pageNumber of pageNumbers) {
        if (pageNumber < 1 || pageNumber > totalPages) {
          logger.warning(`Página ${pageNumber} fuera de rango (1-${totalPages})`);
          continue;
        }

        const singlePagePdf = await PDFDocument.create();
        const [copiedPage] = await singlePagePdf.copyPages(pdfDoc, [pageNumber - 1]);
        singlePagePdf.addPage(copiedPage);

        const pdfBytes = await singlePagePdf.save();
        const pageBuffer = Buffer.from(pdfBytes);

        pages.push({
          pageNumber,
          totalPages,
          buffer: pageBuffer,
          fileName: `${this.getFileNameWithoutExt(fileName)}_page_${pageNumber}.pdf`,
          originalFileName: fileName
        });
      }

      logger.success(`Extraídas ${pages.length} páginas específicas`, {
        pageNumbers,
        fileName
      });

      return pages;

    } catch (error) {
      logger.error('Error extrayendo páginas específicas', error);
      throw error;
    }
  }

  /**
   * Obtiene nombre de archivo sin extensión
   * @param {string} fileName
   * @returns {string}
   */
  getFileNameWithoutExt(fileName) {
    return fileName.replace(/\.[^/.]+$/, '');
  }
}

// Export singleton
const pdfPageSplitter = new PDFPageSplitter();

module.exports = pdfPageSplitter;
