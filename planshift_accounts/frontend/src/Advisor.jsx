import React from 'react';
import { Lightbulb } from 'lucide-react';
import { advice } from './advice.js';
export function Advisor({ plans }) {
  const { title, actions } = advice(plans);
  return (
    <section className="ps-advisor" aria-label="Optimization recommendations">
      <div>
        <Lightbulb size={17} />
        Optimization recommendations
      </div>
      <strong>{title}</strong>
      {actions.map((line) => (
        <p key={line}>{line}</p>
      ))}
      <small>Plan-based suggestions only. No database changes applied.</small>
    </section>
  );
}
