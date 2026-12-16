'use client';

import { useEffect, useState } from 'react';
import { addMinutes, GeneratedSlot, generateSlotsForDay, toIstDateString } from '@adf/shared';
import { Calendar, Clock } from 'lucide-react';
import { apiFetch } from '@/lib/api';

export function SlotPicker({
  doctorId,
  doctorClinicId,
  onSelectSlot,
  selectedStartUtc,
}: {
  doctorId: string;
  doctorClinicId: string;
  onSelectSlot: (slot: GeneratedSlot) => void;
  selectedStartUtc?: string;
}) {
  const days = Array.from({ length: 7 }, (_, i) => toIstDateString(addMinutes(new Date(), i * 24 * 60)));
  const [selectedDate, setSelectedDate] = useState(days[0]);
  const [slots, setSlots] = useState<GeneratedSlot[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiFetch<{ slots: GeneratedSlot[] }>(
      `/doctors/${doctorId}/slots?date=${selectedDate}&doctorClinicId=${doctorClinicId}`,
    )
      .then((res) => {
        if (active) setSlots(res.slots);
      })
      .catch(() => {
        if (!active) return;
        const fallback = generateSlotsForDay({
          dateIst: selectedDate,
          rules: [
            { weekday: 1, startTime: '09:30', endTime: '13:30' },
            { weekday: 2, startTime: '09:30', endTime: '13:30' },
            { weekday: 3, startTime: '09:30', endTime: '13:30' },
            { weekday: 4, startTime: '09:30', endTime: '13:30' },
            { weekday: 5, startTime: '09:30', endTime: '13:30' },
            { weekday: 6, startTime: '09:30', endTime: '13:30' },
            { weekday: 0, startTime: '10:00', endTime: '12:00' },
          ],
          exceptions: [],
          slotMinutes: 15,
          bufferMinutes: 5,
          minNoticeMinutes: 30,
          advanceDays: 14,
          maxPerDay: 30,
          occupied: [],
          nowUtc: new Date(),
        });
        setSlots(fallback);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [doctorId, doctorClinicId, selectedDate]);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {days.map((d, idx) => (
          <button
            key={d}
            type="button"
            onClick={() => setSelectedDate(d)}
            className={`min-h-[44px] shrink-0 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
              selectedDate === d
                ? 'border-emerald-600 bg-emerald-600 text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Calendar className="mr-1 inline h-3.5 w-3.5" />
            {idx === 0 ? 'Today' : idx === 1 ? 'Tomorrow' : d.slice(5)}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-11 animate-pulse rounded-xl bg-slate-200" />
          ))}
        </div>
      ) : slots.length === 0 ? (
        <p className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
          No slots available on {selectedDate}. Try another date.
        </p>
      ) : (
        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
          {slots.map((slot) => {
            const isSelected = selectedStartUtc === slot.startUtc;
            return (
              <button
                key={slot.startUtc}
                type="button"
                disabled={!slot.available}
                onClick={() => onSelectSlot(slot)}
                className={`min-h-[44px] rounded-xl border px-2 text-xs font-semibold transition ${
                  !slot.available
                    ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 line-through'
                    : isSelected
                      ? 'border-emerald-700 bg-emerald-700 text-white ring-2 ring-emerald-300'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                }`}
              >
                <Clock className="mr-1 inline h-3 w-3" />
                {slot.startIst}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
