import React, { useState } from 'react';
import {
  X,
  RefreshCw,
  Mail,
  Lock,
  Trash2,
  Sun,
  Moon,
  LogOut,
  AlertTriangle
} from 'lucide-react';
import {
  updatePassword,
  verifyBeforeUpdateEmail,
  deleteUser,
  signOut
} from 'firebase/auth';
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import type { UserPublic } from '../types';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  user: UserPublic;
  currentEmail: string;
  themeMode: 'light' | 'dark';
  onToggleTheme: (mode: 'light' | 'dark') => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  onClose,
  user,
  currentEmail,
  themeMode,
  onToggleTheme
}) => {
  const [section, setSection] = useState<'menu' | 'username' | 'email' | 'password' | 'delete'>('menu');
  const [newUsername, setNewUsername] = useState(user.username);
  const [newEmail, setNewEmail] = useState(currentEmail);
  const [newPassword, setNewPassword] = useState('');
  const [confirmDeleteText, setConfirmDeleteText] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  if (!open) return null;

  const getCooldownRemainingMinutes = (): number => {
    const raw = user.lastUsernameChangeAt;
    if (!raw) return 0;
    const date = typeof raw?.toDate === 'function' ? raw.toDate() : new Date(raw);
    const diffMs = Date.now() - date.getTime();
    const hourMs = 60 * 60 * 1000;
    if (diffMs < hourMs) {
      return Math.ceil((hourMs - diffMs) / 60000);
    }
    return 0;
  };

  const handleUpdateUsername = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const clean = newUsername.trim().replace(/^@/, '');
    if (!/^[a-zA-Z0-9_.]{3,32}$/.test(clean)) {
      setFeedback({ type: 'err', text: 'Use de 3 a 32 caracteres (letras, números, _ ou .).' });
      return;
    }
    const lower = clean.toLowerCase();
    if (lower === user.usernameLower && clean === user.username) {
      setFeedback({ type: 'ok', text: 'Esse já é o seu nome de usuário atual.' });
      return;
    }
    const remaining = getCooldownRemainingMinutes();
    if (remaining > 0) {
      setFeedback({
        type: 'err',
        text: `Você alterou recentemente. Aguarde ${remaining} minuto(s) para alterar novamente.`
      });
      return;
    }

    setBusy(true);
    try {
      const claimRef = doc(db, 'usernames', lower);
      if (lower !== user.usernameLower) {
        const existingClaim = await getDoc(claimRef);
        if (existingClaim.exists() && existingClaim.data()?.uid !== user.uid) {
          setFeedback({ type: 'err', text: 'Este nome de usuário já está sendo usado por outra pessoa.' });
          setBusy(false);
          return;
        }
        await setDoc(claimRef, {
          uid: user.uid,
          username: clean,
          createdAt: serverTimestamp()
        });
        try {
          await deleteDoc(doc(db, 'usernames', user.usernameLower));
        } catch {
          // ignore if old claim missing
        }
      }

      await updateDoc(doc(db, 'users', user.uid), {
        username: clean,
        usernameLower: lower,
        lastUsernameChangeAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      setFeedback({ type: 'ok', text: 'Nome de usuário atualizado com sucesso!' });
      setSection('menu');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}`);
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const fbUser = auth.currentUser;
    if (!fbUser || !newEmail.trim()) return;
    setBusy(true);
    try {
      await verifyBeforeUpdateEmail(fbUser, newEmail.trim());
      await setDoc(
        doc(db, 'users', user.uid, 'private', 'info'),
        {
          uid: user.uid,
          email: newEmail.trim(),
          themeMode,
          updatedAt: serverTimestamp()
        },
        { merge: true }
      );
      setFeedback({
        type: 'ok',
        text: 'Enviamos um link de confirmação para o novo e-mail! Confirme para concluir a troca.'
      });
    } catch (err: any) {
      if (err?.code === 'auth/requires-recent-login') {
        setFeedback({ type: 'err', text: 'Por segurança, saia e entre novamente antes de trocar o e-mail.' });
      } else {
        setFeedback({ type: 'err', text: err?.message || 'Não foi possível atualizar o e-mail.' });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const fbUser = auth.currentUser;
    if (!fbUser) return;
    if (newPassword.length < 6) {
      setFeedback({ type: 'err', text: 'A nova senha precisa ter no mínimo 6 caracteres.' });
      return;
    }
    setBusy(true);
    try {
      await updatePassword(fbUser, newPassword);
      setNewPassword('');
      setFeedback({ type: 'ok', text: 'Senha alterada com sucesso!' });
      setSection('menu');
    } catch (err: any) {
      if (err?.code === 'auth/requires-recent-login') {
        setFeedback({ type: 'err', text: 'Por segurança, saia e entre novamente antes de trocar a senha.' });
      } else {
        setFeedback({ type: 'err', text: err?.message || 'Não foi possível alterar a senha.' });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (confirmDeleteText.trim().toUpperCase() !== 'APAGAR') {
      setFeedback({ type: 'err', text: 'Digite APAGAR para confirmar a exclusão permanente.' });
      return;
    }
    const fbUser = auth.currentUser;
    if (!fbUser) return;
    setBusy(true);
    try {
      try {
        await deleteDoc(doc(db, 'usernames', user.usernameLower));
      } catch {
        // ignore
      }
      try {
        await deleteDoc(doc(db, 'users', user.uid, 'private', 'info'));
      } catch {
        // ignore
      }
      await deleteDoc(doc(db, 'users', user.uid));
      await deleteUser(fbUser);
      onClose();
    } catch (err: any) {
      if (err?.code === 'auth/requires-recent-login') {
        setFeedback({
          type: 'err',
          text: 'Por segurança do sistema, faça logout e login novamente antes de apagar sua conta.'
        });
      } else {
        setFeedback({ type: 'err', text: err?.message || 'Erro ao apagar conta.' });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            {section === 'menu' && 'Configurações'}
            {section === 'username' && 'Alterar Nome de Usuário'}
            {section === 'email' && 'Adicionar / Alterar E-mail'}
            {section === 'password' && 'Alterar Senha'}
            {section === 'delete' && 'Apagar Conta Permanentemente'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {feedback && (
          <div
            className={`mb-4 rounded-xl p-3 text-xs font-medium ${
              feedback.type === 'ok'
                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                : 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {section === 'menu' && (
          <div className="space-y-2">
            <div className="mb-3 flex items-center justify-between rounded-2xl border border-slate-200 p-3.5 dark:border-slate-800">
              <div className="flex items-center gap-3">
                {themeMode === 'dark' ? (
                  <Moon className="h-5 w-5 text-indigo-400" />
                ) : (
                  <Sun className="h-5 w-5 text-amber-500" />
                )}
                <div>
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                    {themeMode === 'dark' ? 'Modo Noite' : 'Modo Dia'}
                  </p>
                  <p className="text-xs text-slate-500">Aplica ao site inteiro</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onToggleTheme(themeMode === 'dark' ? 'light' : 'dark')}
                className="rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 dark:bg-white dark:text-slate-900"
              >
                Alternar
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setFeedback(null);
                setSection('username');
              }}
              className="flex w-full items-center gap-3 rounded-2xl border border-slate-200 px-4 py-3 text-left text-sm font-medium text-slate-800 transition hover:bg-slate-50 dark:border-slate-800 dark:text-slate-100 dark:hover:bg-slate-800/70"
            >
              <RefreshCw className="h-4 w-4 text-slate-500" />
              <span>Alterar Nome de Usuário</span>
              <span className="ml-auto text-xs text-slate-400">@{user.username}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setFeedback(null);
                setSection('email');
              }}
              className="flex w-full items-center gap-3 rounded-2xl border border-slate-200 px-4 py-3 text-left text-sm font-medium text-slate-800 transition hover:bg-slate-50 dark:border-slate-800 dark:text-slate-100 dark:hover:bg-slate-800/70"
            >
              <Mail className="h-4 w-4 text-slate-500" />
              <span>Adicionar / Alterar E-mail</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setFeedback(null);
                setSection('password');
              }}
              className="flex w-full items-center gap-3 rounded-2xl border border-slate-200 px-4 py-3 text-left text-sm font-medium text-slate-800 transition hover:bg-slate-50 dark:border-slate-800 dark:text-slate-100 dark:hover:bg-slate-800/70"
            >
              <Lock className="h-4 w-4 text-slate-500" />
              <span>Alterar Senha</span>
            </button>

            <button
              type="button"
              onClick={async () => {
                await signOut(auth);
                onClose();
              }}
              className="flex w-full items-center gap-3 rounded-2xl border border-slate-200 px-4 py-3 text-left text-sm font-medium text-slate-800 transition hover:bg-slate-50 dark:border-slate-800 dark:text-slate-100 dark:hover:bg-slate-800/70"
            >
              <LogOut className="h-4 w-4 text-slate-500" />
              <span>Sair da Conta</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setFeedback(null);
                setSection('delete');
              }}
              className="flex w-full items-center gap-3 rounded-2xl border border-rose-200 bg-rose-50/70 px-4 py-3 text-left text-sm font-semibold text-rose-600 transition hover:bg-rose-100 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-400"
            >
              <Trash2 className="h-4 w-4" />
              <span>Apagar Conta</span>
            </button>
          </div>
        )}

        {section === 'username' && (
          <form onSubmit={handleUpdateUsername} className="space-y-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Cooldown de 1 hora entre alterações de nome de usuário.
            </p>
            <input
              type="text"
              value={newUsername}
              onChange={(e) => setNewUsername(e.target.value)}
              placeholder="novo_usuario"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-rose-400 dark:border-slate-700 dark:bg-slate-800"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setSection('menu')}
                className="flex-1 rounded-xl border border-slate-200 py-2.5 text-xs font-semibold dark:border-slate-700"
              >
                Voltar
              </button>
              <button
                type="submit"
                disabled={busy}
                className="flex-1 rounded-xl bg-rose-500 py-2.5 text-xs font-semibold text-white hover:bg-rose-600 disabled:opacity-60"
              >
                Salvar Usuário
              </button>
            </div>
          </form>
        )}

        {section === 'email' && (
          <form onSubmit={handleUpdateEmail} className="space-y-4">
            <input
              type="email"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="novo@email.com"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-rose-400 dark:border-slate-700 dark:bg-slate-800"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setSection('menu')}
                className="flex-1 rounded-xl border border-slate-200 py-2.5 text-xs font-semibold dark:border-slate-700"
              >
                Voltar
              </button>
              <button
                type="submit"
                disabled={busy}
                className="flex-1 rounded-xl bg-rose-500 py-2.5 text-xs font-semibold text-white hover:bg-rose-600 disabled:opacity-60"
              >
                Atualizar E-mail
              </button>
            </div>
          </form>
        )}

        {section === 'password' && (
          <form onSubmit={handleUpdatePassword} className="space-y-4">
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Nova senha (mínimo 6 caracteres)"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-rose-400 dark:border-slate-700 dark:bg-slate-800"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setSection('menu')}
                className="flex-1 rounded-xl border border-slate-200 py-2.5 text-xs font-semibold dark:border-slate-700"
              >
                Voltar
              </button>
              <button
                type="submit"
                disabled={busy}
                className="flex-1 rounded-xl bg-rose-500 py-2.5 text-xs font-semibold text-white hover:bg-rose-600 disabled:opacity-60"
              >
                Salvar Senha
              </button>
            </div>
          </form>
        )}

        {section === 'delete' && (
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-2xl bg-rose-50 p-3.5 text-xs text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
              <AlertTriangle className="h-5 w-5 shrink-0" />
              <p>
                Esta ação apaga permanentemente seu perfil, suas configurações e sua conta de acesso. Não pode ser desfeita.
              </p>
            </div>
            <input
              type="text"
              value={confirmDeleteText}
              onChange={(e) => setConfirmDeleteText(e.target.value)}
              placeholder="Digite APAGAR para confirmar"
              className="w-full rounded-xl border border-rose-300 bg-white px-3.5 py-2.5 text-sm outline-none dark:border-rose-800 dark:bg-slate-800"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setSection('menu')}
                className="flex-1 rounded-xl border border-slate-200 py-2.5 text-xs font-semibold dark:border-slate-700"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleDeleteAccount}
                className="flex-1 rounded-xl bg-rose-600 py-2.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                Confirmar Exclusão
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
