import { type Page } from "@playwright/test";

/**
 * Answer Mapbox requests locally, so tests that open a map don't need a real
 * token or the network. The map loads with an empty style and draws nothing.
 */
export const stubMapbox = async (page: Page) => {
  await page.route(/^https:\/\/[^/]*mapbox\.com\//, (route) => {
    if (route.request().url().includes("/styles/v1/")) {
      return route.fulfill({
        json: { version: 8, name: "E2E", sources: {}, layers: [] },
      });
    }
    return route.fulfill({ status: 204 });
  });
};

/** Small files for FilePond uploads */
export const sampleFiles = {
  /* A valid 1x1 PNG, so the image preview plugin has something to draw */
  png: {
    name: "e2e-pixel.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      "base64"
    ),
  },
  pdf: {
    name: "e2e-document.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4\n% Moped e2e upload\n"),
  },
};

const S3_UPLOAD_URL = "https://moped-e2e-uploads.s3.amazonaws.com/";

/* The signature request is cross-origin and sends an Authorization header */
const corsHeaders = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, content-type",
  "access-control-allow-methods": "GET, POST, OPTIONS",
};

/**
 * Answer the Moped API's upload signature request and the S3 upload, so tests
 * can upload through FilePond without the API or a real bucket.
 * @returns the body of each S3 upload, in order
 */
export const stubFileUpload = async (page: Page, userId: number) => {
  const uploads: string[] = [];

  await page.route(/\/files\/request-signature\?/, (route) => {
    if (route.request().method() === "OPTIONS") {
      return route.fulfill({ status: 204, headers: corsHeaders });
    }
    const params = new URL(route.request().url()).searchParams;
    /* Same shape as the API's keys, so cleanUpFileKey() leaves the original file name */
    const key = `private/project/${params.get("project_id")}/${userId}_20260101000000_e2e_${params.get("file")}`;
    return route.fulfill({
      headers: corsHeaders,
      json: {
        status: "success",
        message: "permission granted",
        uuid: "e2e",
        filename: key,
        credentials: {
          url: S3_UPLOAD_URL,
          fields: { key, policy: "e2e", "x-amz-signature": "e2e" },
        },
      },
    });
  });

  await page.route(`${S3_UPLOAD_URL}**`, (route) => {
    if (route.request().method() === "OPTIONS") {
      return route.fulfill({ status: 204, headers: corsHeaders });
    }
    uploads.push(route.request().postDataBuffer()?.toString("latin1") ?? "");
    return route.fulfill({ status: 204, headers: corsHeaders });
  });

  return uploads;
};

/** Answer the Socrata signal lookup with one signal, instead of Austin's open data API */
export const stubSignals = async (
  page: Page,
  signal: { signalId: string; locationName: string }
) => {
  await page.route("**/resource/p53x-x73x.geojson*", (route) =>
    route.fulfill({
      json: {
        type: "FeatureCollection",
        features: [
          {
            type: "Feature",
            geometry: { type: "Point", coordinates: [-97.75, 30.27] },
            properties: {
              id: `e2e-${signal.signalId}`,
              signal_id: signal.signalId,
              location_name: signal.locationName,
              signal_type: "TRAFFIC",
            },
          },
        ],
      },
    })
  );
};
