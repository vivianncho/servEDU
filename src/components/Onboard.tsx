import Link from "next/link";
import { Icon } from "./ui";

/** Frame for the 6 onboarding steps: back, kicker, n/6, progress, footer tagline. */
export function Onboard({ step, back, children }: { step: number; back?: string; children: React.ReactNode }) {
  return (
    <main className="ob">
      <div>
        <div className="ob-top">
          {step === 1 ? <span className="logo">ServEDU</span> : (
            <>
              {back ? <Link className="icon-btn" href={back} aria-label="Back"><Icon name="back" /></Link> : <span />}
              <span className="kicker">Set up your campus</span>
            </>
          )}
          <span className="n">{step} / 6</span>
        </div>
        <div className="ob-progress" aria-label={`Step ${step} of 6`}>{Array.from({ length: 6 }, (_, i) => <i key={i} className={i < step ? "on" : ""} />)}</div>
      </div>
      <div className="ob-body">{children}</div>
      <p className="tagline">Your campus. Your pace. Your people.</p>
    </main>
  );
}
