FROM node:20-slim

# Instalar LibreOffice
RUN apt-get update && apt-get install -y \
    libreoffice-calc \
    libreoffice-common \
    --no-install-recommends \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Copiar archivos de la aplicación
COPY package*.json ./
RUN npm install --production

COPY . .

# Puerto por defecto de Cloud Run
ENV PORT=8080
EXPOSE 8080

CMD ["node", "index.js"]
