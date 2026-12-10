/**
 * 【關卡 15】共用的小元件：輸入框、按鈕、提示、警示
 *
 * 取代第 6 關的 styles.ts（inputStyle、hintStyle）。Tailwind 的 class 很長，同一組 class 在三個表單重複貼，
 * 改一次要改三處，所以包成元件。這是 Tailwind 專案的慣例：重複的 class 組合 → 元件，不是 → 另外寫 CSS。
 *
 * React 19 起 ref 是普通的 prop，所以 {...register("email")}（裡面有 ref）直接展開到 <TextInput> 上就能用，
 * 不需要 forwardRef。
 */
import { useId, type ComponentProps, type ReactNode } from "react";

export function TextInput(props: ComponentProps<"input">) {
  return (
    <input
      {...props}
      className="mb-2 block w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-zinc-900 placeholder:text-zinc-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 focus:outline-none aria-invalid:border-red-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:ring-indigo-900"
    />
  );
}

// variant 的合法值從 buttonVariants 的 key 推出來：加一種按鈕只改下面那個物件，型別自動跟上（和 Zod 的 z.infer 同一個原則：型別從定義推，不手抄）
type ButtonProps = ComponentProps<"button"> & { variant?: keyof typeof buttonVariants };

// 三種按鈕只差顏色，用 variant 切換；disabled 時變淡、游標變成禁止
const buttonVariants = {
  primary: "bg-indigo-600 text-white hover:bg-indigo-700",
  secondary:
    "border border-zinc-300 bg-white text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800",
  danger: "bg-red-600 text-white hover:bg-red-700",
};

export function Button({ variant = "primary", className = "", ...props }: ButtonProps) {
  return (
    <button
      {...props}
      className={`rounded-md px-4 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${buttonVariants[variant]} ${className}`}
    />
  );
}

/**
 * 欄位下方的小字：規則提示（灰）或錯誤（紅）。id 給 aria-describedby 指過來用（TextField）。
 * 【修正 2026-12】錯誤加 role="alert"：出現時螢幕閱讀器會主動念（理由見 TextField）
 */
export function Hint({
  id,
  error = false,
  children,
}: {
  id?: string;
  error?: boolean;
  children: ReactNode;
}) {
  return (
    <p
      id={id}
      role={error ? "alert" : undefined}
      className={`mb-2 text-xs ${error ? "text-red-600 dark:text-red-400" : "text-zinc-500"}`}
    >
      {children}
    </p>
  );
}

type TextFieldProps = ComponentProps<"input"> & {
  /** 看得到的欄位名稱。placeholder 不能代替它：一打字就消失，螢幕閱讀器也不一定念 */
  label: string;
  /** 規則提示（例如密碼規則），沒有錯誤時顯示 */
  hint?: string;
  /** 驗證錯誤；有的話取代提示，並把欄位標成 invalid */
  error?: string;
};

/**
 * 【修正 2026-12】一個完整的表單欄位：label + 輸入框 + 提示或錯誤，三者用 id 接起來
 *
 * 以前三個表單只有 placeholder，沒有 label：螢幕閱讀器念「編輯文字，空白」，不知道要填什麼；
 * 錯誤訊息只是剛好排在下面，用聽的人不知道它屬於哪個欄位。這裡接上三條線：
 *   htmlFor ↔ id         點 label 會跳到輸入框；欄位的名字就是 label 的文字
 *   aria-describedby     游標進到欄位時，提示或錯誤會接在名字後面念出來
 *   aria-invalid         告訴輔助工具「這格現在是錯的」
 *   role="alert"         錯誤一出現就念。只靠上面兩條不夠：React Hook Form 送出時先把游標移到錯的欄位，
 *                        下一輪畫面才把錯誤畫上去，游標到的那一刻欄位上還沒有錯誤可念；
 *                        離開欄位時才出現的錯誤（onTouched），游標也已經不在那格了
 * id 用 useId 產生：同一頁有兩個表單、或同一個表單出現兩次，id 也不會撞
 *
 * 用法和 TextInput 一樣，{...register("email")} 直接展開（ref 也會跟著傳到 <input>）
 */
export function TextField({ label, hint, error, ...inputProps }: TextFieldProps) {
  const id = useId();
  const messageId = `${id}-message`;
  const message = error ?? hint;
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium">
        {label}
      </label>
      <TextInput
        {...inputProps}
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={message ? messageId : undefined}
      />
      {/* 錯誤和提示用不同的 key：錯誤出現時是新插進來的元素。role="alert" 在元素插進來時一定會念，
          同一個元素中途才改 role 則不一定 */}
      {message && (
        <Hint
          key={error !== undefined ? "error" : "hint"}
          id={messageId}
          error={error !== undefined}
        >
          {message}
        </Hint>
      )}
    </div>
  );
}

/**
 * 整張表單或整頁的訊息。role="alert" 讓螢幕閱讀器會唸出來，也方便測試用 [role="alert"] 找到它
 */
export function Alert({
  tone = "error",
  children,
}: {
  tone?: "error" | "info";
  children: ReactNode;
}) {
  const toneClass =
    tone === "error"
      ? "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300"
      : "bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300";
  return (
    <p role="alert" className={`my-2 rounded-md px-3 py-2 text-sm ${toneClass}`}>
      {children}
    </p>
  );
}
