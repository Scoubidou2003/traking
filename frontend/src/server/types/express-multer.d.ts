/**
 * An uploaded file, with the shape Multer gave the backend services
 * (`Express.Multer.File`); route handlers build it from multipart form data.
 */
declare global {
  namespace Express {
    namespace Multer {
      interface File {
        fieldname: string;
        originalname: string;
        encoding: string;
        mimetype: string;
        size: number;
        buffer: Buffer;
      }
    }
  }
}

export {};
