// Parse dates, events, and addresses from plain text
// More reliable than asking LLM for structured responses

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December'
];

const MONTH_NAME_MAP = MONTH_NAMES.reduce((acc, name) => {
  acc[name.toLowerCase()] = name;
  return acc;
}, {});

function normalizeMonthName(value) {
  if (!value) return '';
  const key = value.toLowerCase();
  return MONTH_NAME_MAP[key] || value.charAt(0).toUpperCase() + value.slice(1).toLowerCase();
}

function normalizeYear(value) {
  if (!value) return '';
  if (value.length === 2) {
    const numeric = parseInt(value, 10);
    return `${numeric >= 50 ? 19 : 20}${value}`;
  }
  return value;
}

function addUniqueMatch(list, candidate) {
  if (!candidate?.original) return;
  if (!list.some(item => item.original === candidate.original)) {
    list.push(candidate);
  }
}

const ADDRESS_INDICATORS = [
  'street',
  'st.',
  'st ',
  'road',
  'rd',
  'avenue',
  'ave',
  'boulevard',
  'blvd',
  'lane',
  'ln',
  'drive',
  'dr',
  'suite',
  'floor',
  'room',
  'hall',
  'hotel',
  'center',
  'centre',
  'park',
  'plaza',
  'building',
  'campus',
  'court',
  'way',
  'mall',
  'city',
  'state',
  'zip',
  'postal'
];

const ADDRESS_STOP_PHRASES = [
  'please fill',
  'maps',
  'copy',
  'add to calendar',
  'download ics',
  'hover',
  'button',
  'calendar',
  'web-btn',
  'clear all'
];

function isLikelyAddress(rawValue) {
  if (!rawValue) return false;
  const value = rawValue.trim();
  if (value.length < 6) return false;

  const lower = value.toLowerCase();
  if (ADDRESS_STOP_PHRASES.some(phrase => lower.includes(phrase))) {
    return false;
  }

  const hasNumber = /\d/.test(value);
  const hasIndicator = ADDRESS_INDICATORS.some(indicator => lower.includes(indicator));
  const hasComma = value.includes(',');
  const hasMultipleWords = value.split(/\s+/).length >= 3;

  return hasIndicator || (hasComma && (hasNumber || hasMultipleWords));
}

/**
 * Parse dates from text
 * Supports various formats like:
 * - "12th January, 2026"
 * - "January 12, 2026"
 * - "12/01/2026"
 * - "2026-01-12"
 */
export function parseDates(text) {
  if (!text) return [];

  const dates = [];
  const currentYear = String(new Date().getFullYear());
  let match;

  // Pattern 0: Ranges like "Saturday, April 5th - Sunday, April 7th"
  const patternRange = /\b(?:(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\s*,?\s*)?(january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s*,?\s*(\d{2,4}))?\s*(?:-|–|to|through)\s*(?:(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\s*,?\s*)?(?:(january|february|march|april|may|june|july|august|september|october|november|december)\s+)?(\d{1,2})(?:st|nd|rd|th)?(?:\s*,?\s*(\d{2,4}))?\b/gi;
  while ((match = patternRange.exec(text)) !== null) {
    const fullMatch = match[0];
    const parts = fullMatch.split(/(?:-|–|to|through)/i);
    const startOriginal = (parts[0] || '').trim();
    const endOriginal = parts.length > 1 ? parts.slice(1).join(' ').trim() : '';

    const startMonth = normalizeMonthName(match[2]);
    const startDay = match[3];
    const startYear = normalizeYear(match[4] || currentYear);

    const endMonth = normalizeMonthName(match[6] || match[2]);
    const endDay = match[7];
    const endYear = normalizeYear(match[8] || match[4] || currentYear);

    if (startOriginal && startDay) {
      addUniqueMatch(dates, {
        original: startOriginal,
        day: startDay,
        month: startMonth,
        year: startYear,
        formatted: `${startMonth} ${startDay}, ${startYear}`
      });
    }

    if (endOriginal && endDay) {
      addUniqueMatch(dates, {
        original: endOriginal,
        day: endDay,
        month: endMonth,
        year: endYear,
        formatted: `${endMonth} ${endDay}, ${endYear}`
      });
    }
  }

  // Pattern 1: "12th January, 2026" or "12 January 2026"
  const pattern1 = /\b(\d{1,2})(?:st|nd|rd|th)?\s+(january|february|march|april|may|june|july|august|september|october|november|december),?\s+(\d{4})\b/gi;
  while ((match = pattern1.exec(text)) !== null) {
    const month = normalizeMonthName(match[2]);
    const year = normalizeYear(match[3]);
    addUniqueMatch(dates, {
      original: match[0],
      day: match[1],
      month,
      year,
      formatted: `${month} ${match[1]}, ${year}`
    });
  }

  // Pattern 2: "January 12, 2026" or "Saturday, January 12th"
  const pattern2 = /\b(?:(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\s*,?\s*)?(january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s*,?\s*(\d{2,4}))?\b/gi;
  while ((match = pattern2.exec(text)) !== null) {
    const month = normalizeMonthName(match[2]);
    const year = normalizeYear(match[4] || currentYear);
    addUniqueMatch(dates, {
      original: match[0],
      month,
      day: match[3],
      year,
      formatted: `${month} ${match[3]}, ${year}`
    });
  }

  // Pattern 3: ISO/dashed "2026-01-12" or "2026/01/12"
  const pattern3 = /\b(\d{4})[/-](\d{1,2})[/-](\d{1,2})\b/g;
  while ((match = pattern3.exec(text)) !== null) {
    const year = match[1];
    const monthIndex = Math.max(1, Math.min(12, parseInt(match[2], 10)));
    const day = match[3];
    const month = MONTH_NAMES[monthIndex - 1];

    addUniqueMatch(dates, {
      original: match[0],
      year,
      month,
      day,
      formatted: `${month} ${day}, ${year}`
    });
  }

  // Pattern 4: Numeric "12/01/2026" or "01-12-26"
  const pattern4 = /\b(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})\b/g;
  while ((match = pattern4.exec(text)) !== null) {
    const first = parseInt(match[1], 10);
    const second = parseInt(match[2], 10);
    const rawYear = normalizeYear(match[3]);

    let month = first;
    let day = second;

    if (first > 12 && second <= 12) {
      month = second;
      day = first;
    } else if (second > 12 && first <= 12) {
      month = first;
      day = second;
    } else if (first > 12 && second > 12) {
      continue;
    }

    const monthIndex = Math.max(1, Math.min(12, month));
    const monthName = MONTH_NAMES[monthIndex - 1];

    addUniqueMatch(dates, {
      original: match[0],
      year: rawYear,
      month: monthName,
      day: String(day),
      formatted: `${monthName} ${day}, ${rawYear}`
    });
  }

  return dates;
}

/**
 * Parse times from text
 * Supports formats like:
 * - "8:00 PM"
 * - "8 PM"
 * - "20:00"
 * - "8:00 PM ONWARDS"
 */
export function parseTimes(text) {
  if (!text) return [];

  const times = [];

  // Pattern: "8:00 PM" or "8 PM" or "8:00 PM ONWARDS"
  const pattern12Hour = /\b(\d{1,2})(?::(\d{2}))?\s*(AM|PM)(?:\s+ONWARDS)?\b/gi;
  let match;
  while ((match = pattern12Hour.exec(text)) !== null) {
    const hours = match[1];
    const minutes = match[2] || '00';
    const period = match[3].toUpperCase();
    times.push({
      original: match[0],
      hours,
      minutes,
      period,
      formatted: `${hours}:${minutes} ${period}`
    });
  }

  // Pattern: 24-hour time like "20:30" or "09.15 hrs"
  const pattern24Hour = /\b([01]?\d|2[0-3])[:.](\d{2})(?:\s*(?:HRS?|HOURS?))?\b/g;
  while ((match = pattern24Hour.exec(text)) !== null) {
    const hours = match[1].padStart(2, '0');
    const minutes = match[2];
    times.push({
      original: match[0],
      hours,
      minutes,
      period: null,
      formatted: `${hours}:${minutes}`
    });
  }

  // Pattern: "NOON" or "MIDNIGHT"
  const keywordPattern = /\b(NOON|MIDNIGHT)\b/gi;
  while ((match = keywordPattern.exec(text)) !== null) {
    const keyword = match[1].toUpperCase();
    const normalized = keyword === 'NOON'
      ? { hours: '12', minutes: '00', period: 'PM', formatted: '12:00 PM' }
      : { hours: '12', minutes: '00', period: 'AM', formatted: '12:00 AM' };

    times.push({
      original: match[0],
      ...normalized
    });
  }

  return times;
}

/**
 * Parse addresses from text
 * Looks for patterns like:
 * - "LEELA HOTEL, RIMAN POINT, MUMBAI"
 * - Street names, city names, etc.
 */
export function parseAddresses(text) {
  if (!text) return [];

  const addresses = [];

  // Look for lines that might contain addresses
  // Common patterns: VENUE, ADDRESS, LOCATION followed by the address
  const venuePattern = /(?:VENUE|ADDRESS|LOCATION)[:\s]*([^\n]+)/gi;
  let match;
  while ((match = venuePattern.exec(text)) !== null) {
    const addressText = match[1].trim();
    if (isLikelyAddress(addressText)) {
      addresses.push({
        fullAddress: addressText,
        original: match[0]
      });
    }
  }

  // Also look for patterns with commas (like "PLACE, AREA, CITY")
  if (addresses.length === 0) {
    const commaPattern = /\b([A-Z][A-Z\s]+(?:HOTEL|HALL|RESORT|CLUB|RESTAURANT|VENUE|PLACE|CENTER|CENTRE)[^,\n]*(?:,\s*[A-Z][A-Z\s]+){1,3})\b/g;
    while ((match = commaPattern.exec(text)) !== null) {
      const addressText = match[1].trim();
      if (addressText.length > 10 && !addresses.some(a => a.fullAddress === addressText) && isLikelyAddress(addressText)) {
        addresses.push({
          fullAddress: addressText,
          original: match[0]
        });
      }
    }
  }

  return addresses;
}

/**
 * Parse event information from text
 * Combines dates, times, and context to create event objects
 */
export function parseEvents(text) {
  if (!text) return [];

  const dates = parseDates(text);
  const times = parseTimes(text);
  const addresses = parseAddresses(text);

  // If we have dates, try to create events
  if (dates.length === 0) return [];

  const events = [];
  const sourceText = text.toLowerCase();

  const getIndex = (value) => {
    if (!value) return -1;
    return sourceText.indexOf(value.toLowerCase());
  };

  const findClosestMatch = (reference, collection, extractor) => {
    const referenceIndex = getIndex(reference.original);
    if (referenceIndex === -1 || collection.length === 0) return null;

    let closest = null;
    let smallestDistance = Number.POSITIVE_INFINITY;

    collection.forEach(item => {
      const targetValue = extractor(item);
      const targetIndex = getIndex(targetValue);
      if (targetIndex === -1) return;
      const distance = Math.abs(targetIndex - referenceIndex);
      if (distance < smallestDistance) {
        closest = item;
        smallestDistance = distance;
      }
    });

    return closest;
  };

  // Look for event names (like "Wedding", "Birthday", etc.)
  const eventNamePattern = /(?:the\s+)?(?:wedding|birthday|anniversary|party|celebration|event|ceremony|reception|conference|meeting|seminar)(?:\s+of\s+([^\n]+))?/gi;
  let match;
  const eventNames = [];
  while ((match = eventNamePattern.exec(text)) !== null) {
    eventNames.push({
      name: match[0].trim(),
      details: match[1]?.trim() || ''
    });
  }

  // Create event objects
  dates.forEach((date, idx) => {
    const closestTime = findClosestMatch(date, times, t => t.original);
    const closestAddress = findClosestMatch(date, addresses, a => a.original || a.fullAddress);

    const event = {
      name: eventNames[idx]?.name || 'Event',
      date: date.formatted,
      time: closestTime?.formatted || times[idx]?.formatted || times[0]?.formatted || '',
      location: closestAddress?.fullAddress || addresses[idx]?.fullAddress || addresses[0]?.fullAddress || '',
      description: eventNames[idx]?.details || ''
    };

    // Add original text context
    if (eventNames[idx]?.details) {
      event.name = `${event.name} - ${eventNames[idx].details}`;
    }

    events.push(event);
  });

  return events;
}

/**
 * Parse all information from text
 * Returns dates, times, addresses, and events
 */
export function parseTextInformation(text) {
  if (!text) {
    return {
      dates: [],
      times: [],
      addresses: [],
      events: []
    };
  }

  return {
    dates: parseDates(text),
    times: parseTimes(text),
    addresses: parseAddresses(text),
    events: parseEvents(text)
  };
}

/**
 * Check if text contains event information
 */
export function hasEventInfo(text) {
  if (!text) return false;

  const dates = parseDates(text);
  const addresses = parseAddresses(text);

  return dates.length > 0 || addresses.length > 0;
}
