import { useEffect, useRef, useState } from 'react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useStore } from '../store-context';

interface NameReq {
  title: string;
  initial: string;
  resolve: (v: string | null) => void;
}
interface ConfirmReq {
  message: string;
  action: string;
  resolve: (v: boolean) => void;
}

/** Provides the store's name prompt and confirm dialogs as shadcn dialogs. */
export function Prompts() {
  const store = useStore();
  const [nameReq, setNameReq] = useState<NameReq | null>(null);
  const [confirmReq, setConfirmReq] = useState<ConfirmReq | null>(null);
  const [text, setText] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    store.prompts = {
      askName: (title, initial) =>
        new Promise((resolve) => {
          setText(initial);
          setNameReq({ title, initial, resolve });
        }),
      confirm: (message, action = 'OK') => new Promise((resolve) => setConfirmReq({ message, action, resolve })),
    };
  }, [store]);

  const closeName = (value: string | null) => {
    nameReq?.resolve(value && value.trim() ? value.trim() : null);
    setNameReq(null);
  };
  const closeConfirm = (ok: boolean) => {
    confirmReq?.resolve(ok);
    setConfirmReq(null);
  };

  return (
    <>
      <Dialog open={!!nameReq} onOpenChange={(open) => !open && closeName(null)}>
        <DialogContent className="sm:max-w-md" onOpenAutoFocus={(e) => (e.preventDefault(), inputRef.current?.select())}>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              closeName(text);
            }}
          >
            <DialogHeader>
              <DialogTitle>{nameReq?.title}</DialogTitle>
            </DialogHeader>
            <Input ref={inputRef} value={text} maxLength={100} onChange={(e) => setText(e.target.value)} />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => closeName(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={!text.trim()}>
                Save
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!confirmReq} onOpenChange={(open) => !open && closeConfirm(false)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Are you sure?</AlertDialogTitle>
            <AlertDialogDescription>{confirmReq?.message}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => closeConfirm(false)}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => closeConfirm(true)}>{confirmReq?.action}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
