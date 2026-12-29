import React from 'react';

/**
 * Minimal backdrop — soft vignette + faint hairline grid.
 * No blobs, no streaks, no colour. Pure depth, nothing more.
 */
export default function Backdrop() {
  return (
    <div className="backdrop" aria-hidden="true">
      <div className="backdrop-grid" />
    </div>
  );
}
