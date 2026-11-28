import { Check } from 'lucide-react';

export function PasswordRules({ value, attempted = false }: { value: string; attempted?: boolean }) {
  const color = (valid: boolean) => valid ? 'text-green' : value || attempted ? 'text-red' : 'text-muted';
  return <div className="flex flex-wrap gap-x-4 gap-y-1 text-label font-bold">
    <span className={`flex items-center gap-1 ${color(value.length >= 8 && value.length <= 64)}`}><Check size={13} strokeWidth={2}/>8~64자</span>
    <span className={`flex items-center gap-1 ${color(/[a-zA-Z]/.test(value) && /\d/.test(value) && /[^a-zA-Z0-9\s]/.test(value) && !/\s/.test(value))}`}><Check size={13} strokeWidth={2}/>영문, 숫자, 특수문자 모두 포함</span>
  </div>;
}
