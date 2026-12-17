import { useState } from "react";
import { Sparkles } from "lucide-react";
import { PanelInput, PanelList, PanelOption } from "./parts";

const ITEMS = ["First item", "Second item", "Third item"];

/** Proves the overlay's focus and keys: a text field, a list to move through, Tab staying inside. */
export function SampleView({ sticky }: { sticky: boolean }) {
  const [text, setText] = useState("");
  const [active, setActive] = useState(0);
  return (
    <div className="panel-card" aria-label="Hello, overlay">
      <PanelInput
        icon={<Sparkles size="1.077rem" aria-hidden="true" />}
        aria-label="Text"
        placeholder={sticky ? "Hello, sticky overlay" : "Hello, overlay"}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
          if (!step) return;
          e.preventDefault();
          setActive((i) => (i + step + ITEMS.length) % ITEMS.length);
        }}
      />
      <PanelList aria-label="Items">
        {ITEMS.map((item, i) => (
          <PanelOption key={item} selected={i === active} keepFocus={false} onMouseMove={() => setActive(i)}>
            {item}
          </PanelOption>
        ))}
      </PanelList>
      <div className="panel-actions">
        <button type="button" className="btn">
          A button
        </button>
      </div>
    </div>
  );
}
