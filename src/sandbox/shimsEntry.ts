import cheerio from 'cheerio-without-node-native';
import CryptoJS from 'crypto-js';

(globalThis as Record<string, unknown>).__p9Shims = {
  cheerio,
  CryptoJS,
};
