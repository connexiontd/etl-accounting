#!/bin/bash

# Script para fix el parsing de CloudEvent en todos los workers

echo "Fixing CloudEvent parsing in all workers..."

# El fix pattern que necesitamos
FIX_EXPORT='exports.WORKER_NAME = async (cloudEvent) => {
  try {
    // Para Gen2 con Pub/Sub via Eventarc, el formato es:
    // cloudEvent.data = Buffer (base64-encoded message data)
    // cloudEvent.message_id = string
    // cloudEvent.publish_time = string

    // Parsear el mensaje desde Buffer
    let data;
    if (Buffer.isBuffer(cloudEvent.data)) {
      // Gen2 Eventarc: data es Buffer
      data = JSON.parse(cloudEvent.data.toString());
    } else if (typeof cloudEvent.data === "string") {
      // Gen2 Eventarc alternativo: data es string
      data = JSON.parse(cloudEvent.data);
    } else if (cloudEvent.data && typeof cloudEvent.data === "object" && !Array.isArray(cloudEvent.data)) {
      // Testing local o formato diferente
      data = cloudEvent.data;
    } else {
      throw new Error(`Unexpected cloudEvent.data type: ${typeof cloudEvent.data}`);
    }

    const message = { json: data };
    await HANDLER_FUNCTION(message);
  } catch (error) {
    logger.error("[WORKER_NAME] Error fatal:", error);
    throw error; // Pub/Sub hará retry
  }
};'

echo "✅ Fix pattern ready"
echo "Now apply manually to each worker..."
