// Открытые настройки сайта. Ключ Firebase не секретный: доступ ограничивают правила базы (database.rules.json)
export const firebaseConfig = {
  apiKey: 'AIzaSyCSYV7124lKVohkTwVpRBGFIpJd77jNB4w',
  authDomain: 'photosite-b0951.firebaseapp.com',
  databaseURL: 'https://photosite-b0951-default-rtdb.europe-west1.firebasedatabase.app',
  projectId: 'photosite-b0951',
  storageBucket: 'photosite-b0951.firebasestorage.app',
  messagingSenderId: '17568125749',
  appId: '1:17568125749:web:19fc2c9e53e081fecbb27c'
};
export const DB_URL = firebaseConfig.databaseURL;

// Кому можно в админку. Тот же номер стоит в правилах базы
export const ADMIN_UID = 'uOaKHZeejZZZm8BR1Ys739Hgtnr2';

export const CLOUD = 'vi68bvcr';
export const UPLOAD_PRESET = 'Photosite';
