import mongoose from 'mongoose';
import { Readable } from 'stream';
import { AppError } from '../../utils/errors';

export interface StorageAdapter {
  saveFile(key: string, buffer: Buffer, mimeType: string): Promise<void>;
  getFileStream(key: string): Promise<Readable>;
  readFileBuffer(key: string): Promise<Buffer>;
  deleteFile(key: string): Promise<void>;
}

const BUCKET_NAME = 'hireflow_files';

class MongoGridFsStorageAdapter implements StorageAdapter {
  private getBucket(): mongoose.mongo.GridFSBucket {
    const db = mongoose.connection.db;
    if (!db) {
      throw new AppError(503, 'DATABASE_ERROR', 'MongoDB connection is not ready for file storage');
    }
    return new mongoose.mongo.GridFSBucket(db, { bucketName: BUCKET_NAME });
  }

  async saveFile(key: string, buffer: Buffer, mimeType: string): Promise<void> {
    const bucket = this.getBucket();
    // Replace any pre-existing file with the same key cleanly
    await this.deleteFile(key);

    await new Promise<void>((resolve, reject) => {
      const uploadStream = bucket.openUploadStream(key, {
        metadata: { mimeType, storedAt: new Date() },
      });
      uploadStream.on('error', (err) => reject(err));
      uploadStream.on('finish', () => resolve());
      uploadStream.end(buffer);
    });
  }

  async getFileStream(key: string): Promise<Readable> {
    const bucket = this.getBucket();
    const files = await bucket.find({ filename: key }).limit(1).toArray();
    const file = files[0];
    if (!file) {
      throw new AppError(404, 'NOT_FOUND', 'Stored file not found in MongoDB');
    }
    return bucket.openDownloadStream(file._id);
  }

  async readFileBuffer(key: string): Promise<Buffer> {
    const stream = await this.getFileStream(key);
    const chunks: Buffer[] = [];
    return new Promise<Buffer>((resolve, reject) => {
      stream.on('data', (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
      stream.on('error', (err) => reject(err));
      stream.on('end', () => resolve(Buffer.concat(chunks)));
    });
  }

  async deleteFile(key: string): Promise<void> {
    const bucket = this.getBucket();
    const files = await bucket.find({ filename: key }).toArray();
    for (const file of files) {
      await bucket.delete(file._id);
    }
  }
}

export const storageAdapter: StorageAdapter = new MongoGridFsStorageAdapter();
