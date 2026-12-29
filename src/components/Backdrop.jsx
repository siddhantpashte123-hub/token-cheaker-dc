import React from 'react';

/** Animated aurora/streak background + grain. Pure CSS, see style.css (.aurora-*). */
export default function Backdrop() {
  return (
    <div className="aurora" aria-hidden="true">
      <div className="aurora-blob blob-1" />
      <div className="aurora-blob blob-2" />
      <div className="aurora-blob blob-3" />
      <div className="aurora-streak streak-1" />
      <div className="aurora-streak streak-2" />
      <div className="aurora-grid" />
    </div>
  );
}
