import type { ApexApi } from './index';

declare global {
  interface Window {
    apex: ApexApi;
  }
}

export {};
