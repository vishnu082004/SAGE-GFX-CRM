import React from 'react';
import { Search } from 'lucide-react';

export default function SearchInput({
  value,
  onChange,
  placeholder,
  width = 250,
}) {
  return (
    <div className="search-input">
      <Search size={15} aria-hidden="true" />
      <input
        className="input"
        style={{ minWidth: width }}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={placeholder}
      />
    </div>
  );
}
