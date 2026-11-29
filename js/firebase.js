import { initializeApp } from "https://www.gstatic.com/firebasejs/10.13.2/firebase-app.js";
import {
  getFirestore, collection, addDoc, updateDoc, deleteDoc, doc, onSnapshot, writeBatch
} from "https://www.gstatic.com/firebasejs/10.13.2/firebase-firestore.js";
import {
  initializeAuth, browserLocalPersistence, browserSessionPersistence,
  signInWithEmailAndPassword, createUserWithEmailAndPassword, sendPasswordResetEmail,
  GoogleAuthProvider, signInWithPopup, browserPopupRedirectResolver,
  EmailAuthProvider, linkWithCredential, updatePassword,
  signOut, onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.13.2/firebase-auth.js";

// Config pública do Firebase (não é segredo — a proteção real são as regras do Firestore).
const firebaseConfig = {
  apiKey: "AIzaSyACMlPGT7XThqoQCOCtYLawtaImDo3f3sQ",
  authDomain: "controlefinanceiro-e7216.firebaseapp.com",
  projectId: "controlefinanceiro-e7216",
  storageBucket: "controlefinanceiro-e7216.appspot.com",
  messagingSenderId: "1050411702051",
  appId: "1:1050411702051:web:b18599c374865d050d1e96"
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
// Sessão guardada em localStorage (não IndexedDB): mais fiável com bloqueadores de rastreamento.
export const auth = initializeAuth(app, {
  persistence: [browserLocalPersistence, browserSessionPersistence]
});
auth.languageCode = "pt";
export const COL = "movimentacoes";

/* Autenticação por email e palavra-passe */
export const entrar = (email, senha) => signInWithEmailAndPassword(auth, email.trim(), senha);
export const criarConta = (email, senha) => createUserWithEmailAndPassword(auth, email.trim(), senha);
export const recuperarSenha = (email) => sendPasswordResetEmail(auth, email.trim());
export const sair = () => signOut(auth);

/* Login com Google (popup). O resolver é passado aqui, e não no initializeAuth,
   para não atrasar o arranque do app. */
export function entrarComGoogle() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  return signInWithPopup(auth, provider, browserPopupRedirectResolver);
}
/* Palavra-passe na MESMA conta (mesmo UID) — permite entrar onde o popup do Google não funciona,
   como o app instalado no ecrã principal do iPhone. */
export const temSenha = () => !!auth.currentUser?.providerData.some((p) => p.providerId === "password");
export async function definirSenha(senha) {
  const u = auth.currentUser;
  if (!u || !u.email) throw Object.assign(new Error("Sem sessão iniciada"), { code: "auth/no-current-user" });
  if (temSenha()) return updatePassword(u, senha);
  await linkWithCredential(u, EmailAuthProvider.credential(u.email, senha));
  await u.reload();
}
export { collection, addDoc, updateDoc, deleteDoc, doc, onSnapshot, writeBatch, onAuthStateChanged };
