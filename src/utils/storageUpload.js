// src/utils/storageUpload.js
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { storage } from '../firebaseConfig';

/**
 * 단일 File 객체를 Firebase Storage에 업로드하고 { name, url, storagePath } 반환
 */
export async function uploadFileToStorage(file, folder = 'hr_files') {
  const safeName = file.name.replace(/[^a-zA-Z0-9._-가-힣]/g, '_');
  const storagePath = `${folder}/${Date.now()}_${Math.random().toString(36).slice(2, 7)}_${safeName}`;
  const fileRef = ref(storage, storagePath);

  await uploadBytes(fileRef, file, {
    contentDisposition: `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`,
  });

  const url = await getDownloadURL(fileRef);
  return {
    name: file.name,
    url,          // Storage 다운로드 URL
    dataUrl: url, // 기존 다운로드 버튼(href={file.dataUrl})과 100% 자동 호환!
    storagePath,
  };
}
