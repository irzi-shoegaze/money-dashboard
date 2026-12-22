import Link from "next/link";
import { DemoBankButton } from "@/components/DemoBank";
import { FeedConnect } from "@/components/FeedConnect";
import { ImportStatement } from "@/components/ImportStatement";
import { AkahuButton, LinkBankButton, TestModeNote } from "@/components/PlaidButtons";
import { countryOf } from "@/lib/countries";
import { getUser } from "@/lib/data";
import { addChoices } from "@/lib/providers";

// The one empty state for "no bank data yet": says what the page will show and gives the next step.
// Users with only investment accounts get copy that fits what they have.
export async function EmptyBank({ title = "Mulai catat uangmu", body = "Impor mutasi rekening, foto struk, atau ketik transaksi sendiri. Dashboard terisi dari situ.", children }: { title?: string; body?: string; children?: React.ReactNode }) {
  const { supabase, user } = await getUser();
  const { data } = await supabase.from("accounts").select("id, name, custom_name, manual, user_id, type");
  const own = (data ?? []).filter((a) => a.user_id === user?.id);
  const country = countryOf(user?.user_metadata?.profile?.country);
  const choices = addChoices(country.code); // the same choices as /accounts/add
  const investOnly = !!own.length && own.every((a) => a.type === "investment");
  return (
    <div className="card p-10 max-w-xl mx-auto mt-6 text-center space-y-5">
      <h2 className="text-2xl font-semibold">{title}</h2>
      <p className="text-sm text-muted">
        {investOnly ? "Akunmu baru investasi. Pengeluaran dan budget dihitung dari rekening, tunai, atau transaksi yang kamu catat." : body}
      </p>
      <div className="flex flex-col items-center gap-3">
        {choices.feeds.map((f) => <FeedConnect key={f} id={f} country={country.code} />)}
        {choices.bank === "akahu" && <AkahuButton primary />}
        {choices.bank === "plaid" && <LinkBankButton label={investOnly ? "Link a bank or card" : "Link a bank"} primary />}
        {choices.sandbox && <LinkBankButton sandbox label="Use a test bank (sandbox)" />}
        {choices.sandbox && <TestModeNote />}
        <ImportStatement accounts={own.filter((a) => a.manual).map((a) => ({ id: a.id, label: a.custom_name || a.name }))} locale={country.locale} currency={country.currency} />
        {choices.demo && <DemoBankButton />}
        {children ?? <Link href="/transactions" className="text-sm underline underline-offset-2">Catat transaksi</Link>}
        <Link href="/accounts/add" className="text-sm text-muted underline underline-offset-2 hover:text-ink">Cara lain menambah akun</Link>
      </div>
    </div>
  );
}
