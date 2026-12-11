declare module "bakong-khqr" {
  export const khqrData: {
    currency: {
      khr: number;
      usd: number;
    };
  };

  export interface IndividualOptionalData {
    currency?: number;
    amount?: number;
    billNumber?: string;
    mobileNumber?: string;
    storeLabel?: string;
    terminalLabel?: string;
    purposeOfTransaction?: string;
    expirationTimestamp?: number;
    merchantCategoryCode?: string;
  }

  export class IndividualInfo {
    constructor(
      bakongAccountID: string,
      merchantName: string,
      merchantCity: string,
      optional?: IndividualOptionalData
    );
  }

  export interface KhqrGenerateResponse {
    status: {
      code: number;
      errorCode: number | null;
      message: string | null;
    };
    data: {
      qr: string;
      md5: string;
    } | null;
  }

  export class BakongKHQR {
    generateIndividual(info: IndividualInfo): KhqrGenerateResponse;
    static verify(qrString: string): { isValid: boolean };
  }
}
