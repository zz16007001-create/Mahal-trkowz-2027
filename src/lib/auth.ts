/**
 * Firebase Authentication service with localized Arabic error messages
 */

import {
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  sendPasswordResetEmail,
  EmailAuthProvider,
  reauthenticateWithCredential,
  User,
  onAuthStateChanged,
} from 'firebase/auth';
import { auth } from './firebase';

/**
 * تحويل أكواد أخطاء Firebase إلى رسائل عربية واضحة ومبسطة
 */
export function getArabicAuthError(errorCode: string): string {
  switch (errorCode) {
    case 'auth/invalid-email':
    case 'auth/missing-email':
      return 'صيغة البريد الإلكتروني غير صحيحة';
    case 'auth/user-disabled':
      return 'تم تعطيل هذا الحساب. يرجى التواصل مع الإدارة';
    case 'auth/user-not-found':
      return 'لا يوجد حساب مسجل بهذا البريد الإلكتروني';
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'بيانات الدخول غير صحيحة (تحقق من البريد أو كلمة المرور)';
    case 'auth/too-many-requests':
      return 'تم حظر المحاولات مؤقتاً لكثرة الطلبات. انتظر قليلاً';
    case 'auth/network-request-failed':
      return 'تعذر الاتصال بالشبكة. تأكد من اتصال الإنترنت';
    case 'auth/weak-password':
      return 'كلمة المرور ضعيفة، يجب أن تكون 6 أحرف على الأقل';
    case 'auth/requires-recent-login':
      return 'يجب إعادة تسجيل الدخول أولاً لإتمام هذه العملية';
    case 'auth/user-mismatch':
      return 'بيانات الحساب لا تطابق الحساب المسجل حالياً';
    case 'auth/operation-not-allowed':
      return 'هذه الخدمة غير مفعلة في إعدادات Firebase';
    default:
      return 'حدث خطأ أثناء تنفيذ العملية. حاول مجدداً';
  }
}

/**
 * تسجيل الدخول بالبريد وكلمة المرور
 */
export async function signIn(email: string, pass: string): Promise<User> {
  if (!auth) {
    throw new Error('لم يتم إعداد اتصال Firebase بعد. يرجى ضبط متغيرات البيئة VITE_FIREBASE_*.');
  }
  try {
    const cred = await signInWithEmailAndPassword(auth, email.trim(), pass);
    return cred.user;
  } catch (err: any) {
    const message = getArabicAuthError(err?.code || '');
    throw new Error(message);
  }
}

/**
 * إرسال رابط إعادة تعيين كلمة المرور عبر البريد الإلكتروني (يعمل لحساب الإدارة أو الكاشير)
 */
export async function resetPassword(email: string): Promise<void> {
  if (!auth) {
    throw new Error('لم يتم إعداد اتصال Firebase بعد.');
  }
  const normalizedEmail = email.trim();
  if (!normalizedEmail) {
    throw new Error('يرجى إدخال البريد الإلكتروني');
  }
  try {
    await sendPasswordResetEmail(auth, normalizedEmail);
  } catch (err: any) {
    const code = err?.code || '';
    // عدم كشف ما إذا كان البريد مسجلاً أم لا
    if (code === 'auth/user-not-found') {
      return;
    }
    throw new Error(getArabicAuthError(code));
  }
}

/**
 * إعادة التحقق من هوية المستخدم الحالي باستخدام كلمة مرور حسابه في Firebase
 */
export async function reauthenticateCurrentUser(password: string): Promise<void> {
  if (!auth || !auth.currentUser || !auth.currentUser.email) {
    throw new Error('لا يوجد حساب مسجل دخول حالياً');
  }
  if (!password) {
    throw new Error('يرجى إدخال كلمة مرور الحساب الحالي');
  }
  try {
    const credential = EmailAuthProvider.credential(auth.currentUser.email, password);
    await reauthenticateWithCredential(auth.currentUser, credential);
  } catch (err: any) {
    const code = err?.code || '';
    if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
      throw new Error('كلمة مرور الحساب غير صحيحة');
    }
    throw new Error(getArabicAuthError(code));
  }
}

/**
 * تسجيل الخروج
 */
export async function signOut(): Promise<void> {
  if (!auth) return;
  await firebaseSignOut(auth);
}

/**
 * مراقبة حالة المصادقة
 */
export function subscribeToAuth(callback: (user: User | null) => void) {
  if (!auth) {
    queueMicrotask(() => callback(null));
    return () => {};
  }
  return onAuthStateChanged(auth, callback);
}
