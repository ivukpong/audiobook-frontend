export interface User {
  id: string; name: string; email: string;
  role: 'ADMIN' | 'BUYER'; createdAt: string;
}

export interface BookChapter {
  id: string;
  title: string;
  order: number;
  durationSec: number;
  mediaStorageKey?: string;
}

export interface Book {
  id: string; title: string; author: string; description: string;
  coverUrl: string; price: number; currency: string; durationSec: number;
  featured: boolean; published: boolean;
  spotifyUrl?: string; appleBooksUrl?: string;
  googlePlayUrl?: string; audibleUrl?: string; findawayUrl?: string;
  chapterCount?: number;
  chapters?: BookChapter[];
  coverStorageKey?: string;
  mediaStorageKey?: string;
  createdAt: string;
}
export type PurchaseStatus = 'PENDING' | 'COMPLETED' | 'FAILED' | 'REFUNDED';
export interface Purchase {
  id: string; bookId: string; book: Book;
  amountPaid: number; currency: string;
  status: PurchaseStatus; createdAt: string;
}
export interface AdminPurchase {
  id: string;
  user: Pick<User, 'id' | 'name' | 'email'>;
  book: Pick<Book, 'id' | 'title'>;
  amountPaid: number; currency: string; paystackRef: string;
  status: PurchaseStatus; createdAt: string; updatedAt: string;
}
export interface AuthTokens { accessToken: string; refreshToken: string; }
