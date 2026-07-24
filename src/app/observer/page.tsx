import { DodecaReadingForm } from "@/components/reading/DodecaReadingForm";

export default function ObserverLanding() {
  return (
    <main className="observer-reading-page observer-birthgate observer-emerge">
      <header className="observer-reading-hero">
        <p>ØDIN</p>
        <h1>ØDIN</h1>
        <span>Enter your birth coordinates. See your Whole Body.</span>
      </header>
      <DodecaReadingForm />
    </main>
  );
}
