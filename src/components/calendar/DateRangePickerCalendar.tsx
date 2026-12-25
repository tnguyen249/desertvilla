"use client";

import { useEffect, useMemo, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { formatInTimeZone } from "date-fns-tz";
import { APP_TIMEZONE } from "@/lib/format";
import { cn } from "@/lib/utils";

interface DateRangePickerCalendarProps {
  checkInDate: string;
  checkOutDate: string;
  onChange: (nextCheckIn: string, nextCheckOut: string) => void;
}

const WEEKDAYS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

function isValidDateStr(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function formatDisplayDate(dateStr: string): string {
  if (!isValidDateStr(dateStr)) return "Chưa chọn";
  const [y, m, d] = dateStr.split("-");
  return `${d}/${m}/${y}`;
}

function getTodayVn(): string {
  return formatInTimeZone(new Date(), APP_TIMEZONE, "yyyy-MM-dd");
}

function buildMonthGrid(year: number, monthIndex: number): Array<string | null> {
  const firstDayUtc = new Date(Date.UTC(year, monthIndex, 1));
  const jsWeekday = firstDayUtc.getUTCDay(); // 0 = CN, 1 = T2 ... 6 = T7
  const leadingEmpty = jsWeekday === 0 ? 6 : jsWeekday - 1;
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();

  const cells: Array<string | null> = [];
  for (let i = 0; i < leadingEmpty; i++) {
    cells.push(null);
  }
  for (let day = 1; day <= daysInMonth; day++) {
    const mm = String(monthIndex + 1).padStart(2, "0");
    const dd = String(day).padStart(2, "0");
    cells.push(`${year}-${mm}-${dd}`);
  }
  return cells;
}

function diffNights(checkInStr: string, checkOutStr: string): number {
  if (!isValidDateStr(checkInStr) || !isValidDateStr(checkOutStr)) return 0;
  const [iy, im, id] = checkInStr.split("-").map(Number);
  const [oy, om, od] = checkOutStr.split("-").map(Number);
  return Math.round(
    (Date.UTC(oy, om - 1, od) - Date.UTC(iy, im - 1, id)) / (1000 * 60 * 60 * 24)
  );
}

export function DateRangePickerCalendar({
  checkInDate,
  checkOutDate,
  onChange,
}: DateRangePickerCalendarProps) {
  const todayStr = useMemo(() => getTodayVn(), []);

  // Tự động suy luận trạng thái: khi đã có ngày nhận nhưng chưa có ngày trả -> đang chọn ngày trả
  const selectingEnd = isValidDateStr(checkInDate) && !isValidDateStr(checkOutDate);

  const initialAnchor = isValidDateStr(checkInDate) ? checkInDate : todayStr;
  const [viewYear, setViewYear] = useState(() => Number(initialAnchor.slice(0, 4)));
  const [viewMonth, setViewMonth] = useState(
    () => Number(initialAnchor.slice(5, 7)) - 1
  );

  // Đồng bộ tháng đang xem khi ngày nhận phòng thay đổi từ bên ngoài
  useEffect(() => {
    if (!isValidDateStr(checkInDate)) return;
    setViewYear(Number(checkInDate.slice(0, 4)));
    setViewMonth(Number(checkInDate.slice(5, 7)) - 1);
  }, [checkInDate]);

  const cells = useMemo(
    () => buildMonthGrid(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  const nights = useMemo(
    () => diffNights(checkInDate, checkOutDate),
    [checkInDate, checkOutDate]
  );

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleDayClick = (clickedDate: string) => {
    if (!selectingEnd) {
      // Lần chọn 1: đặt ngày nhận phòng, xóa tạm ngày trả phòng để nhân viên chọn ngày tiếp theo
      onChange(clickedDate, "");
      return;
    }

    // Lần chọn 2: nếu chọn sau ngày nhận -> hoàn tất khoảng ngày
    if (isValidDateStr(checkInDate) && clickedDate > checkInDate) {
      onChange(checkInDate, clickedDate);
      return;
    }

    // Nếu chọn ngày <= ngày nhận -> đặt lại làm ngày nhận phòng mới
    onChange(clickedDate, "");
  };

  const monthLabel = `Tháng ${String(viewMonth + 1).padStart(2, "0")}/${viewYear}`;

  return (
    <div className="space-y-2.5 rounded-lg border bg-background p-3">
      {/* Hiển thị tóm tắt ngày đã chọn */}
      <div className="grid grid-cols-2 gap-2">
        <div
          className={cn(
            "rounded-md border px-3 py-2 text-left transition-colors",
            !selectingEnd
              ? "border-primary bg-primary/5 ring-1 ring-primary/30"
              : "bg-card"
          )}
        >
          <div className="text-[11px] font-medium text-muted-foreground">
            Ngày nhận phòng (14:00)
          </div>
          <div className="mt-0.5 flex items-center gap-1.5 text-sm font-semibold text-foreground">
            <CalendarDays className="h-3.5 w-3.5 text-primary" />
            {formatDisplayDate(checkInDate)}
          </div>
        </div>

        <div
          className={cn(
            "rounded-md border px-3 py-2 text-left transition-colors",
            selectingEnd
              ? "border-primary bg-primary/5 ring-1 ring-primary/30"
              : "bg-card"
          )}
        >
          <div className="text-[11px] font-medium text-muted-foreground">
            Ngày trả phòng (12:00)
          </div>
          <div className="mt-0.5 flex items-center gap-1.5 text-sm font-semibold text-foreground">
            <CalendarDays className="h-3.5 w-3.5 text-primary" />
            {formatDisplayDate(checkOutDate)}
          </div>
        </div>
      </div>

      {/* Gợi ý thao tác cho nhân viên */}
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>
          {selectingEnd
            ? "Chọn ngày trả phòng trên lịch bên dưới."
            : "Nhấn ngày bắt đầu để chọn khoảng lưu trú mới."}
        </span>
        {nights > 0 && (
          <span className="rounded-full bg-primary/10 px-2 py-0.5 font-semibold text-primary">
            {nights} đêm
          </span>
        )}
      </div>

      {/* Điều hướng tháng */}
      <div className="flex items-center justify-between pt-1">
        <button
          type="button"
          onClick={handlePrevMonth}
          className="rounded-md border p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
          aria-label="Tháng trước"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <div className="text-sm font-semibold text-foreground">{monthLabel}</div>
        <button
          type="button"
          onClick={handleNextMonth}
          className="rounded-md border p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
          aria-label="Tháng sau"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      {/* Tiêu đề thứ trong tuần */}
      <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-muted-foreground">
        {WEEKDAYS.map((day) => (
          <div key={day} className="py-1">
            {day}
          </div>
        ))}
      </div>

      {/* Lưới ngày trong tháng */}
      <div className="grid grid-cols-7 gap-1">
        {cells.map((dateStr, idx) => {
          if (!dateStr) {
            return <div key={`empty-${idx}`} className="h-8" />;
          }

          const dayNum = Number(dateStr.slice(8, 10));
          const isToday = dateStr === todayStr;
          const isStart = isValidDateStr(checkInDate) && dateStr === checkInDate;
          const isEnd = isValidDateStr(checkOutDate) && dateStr === checkOutDate;
          const isInRange =
            isValidDateStr(checkInDate) &&
            isValidDateStr(checkOutDate) &&
            dateStr > checkInDate &&
            dateStr < checkOutDate;

          return (
            <button
              key={dateStr}
              type="button"
              onClick={() => handleDayClick(dateStr)}
              aria-label={`Chọn ngày ${formatDisplayDate(dateStr)}`}
              className={cn(
                "flex h-8 w-full items-center justify-center rounded-md text-xs font-medium transition-colors",
                isStart || isEnd
                  ? "bg-primary font-bold text-primary-foreground shadow-sm"
                  : isInRange
                    ? "bg-primary/15 text-primary"
                    : "hover:bg-muted text-foreground",
                isToday && !isStart && !isEnd && "ring-1 ring-primary/60 font-bold"
              )}
            >
              {dayNum}
            </button>
          );
        })}
      </div>
    </div>
  );
}
