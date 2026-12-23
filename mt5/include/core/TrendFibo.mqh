//+------------------------------------------------------------------+
//| «Тренд + Фибо» (trendFibo.ts): H4 линии тренда, M30 зоны и Фибо,  |
//| вход по свече M5 / M30 / H4.                                       |
//+------------------------------------------------------------------+
#ifndef BK_CORE_TF
#define BK_CORE_TF

#include "Zs.mqh"

#define TF_LINE_LOOKBACK  120
#define TF_LINE_MAX_BACK  8
#define TF_LINE_MIN_SPAN  4
#define TF_FIBO_LOOKBACK  200
#define TF_FIBO_MAX_AGE   120
#define TF_FIBO_MIN_ATR   1.5
#define TF_BREAK_ATR      0.1
#define TF_BREAK_LOOKBACK 380
#define TF_RETURN_ATR     0.5
#define TF_TOUCH_ATR      0.5
#define TF_NEAR_ZONE_ATR  1.5
#define TF_BASE_LOOKBACK  48
#define TF_STOP_ATR       0.05
#define TF_PATTERN_ATR    0.5
#define TF_FILL_RR        1.2
#define TF_M30            1800

// виды входа по убыванию силы
#define TF_RETEST 0
#define TF_FIBO   1
#define TF_PROBOY 2
#define TF_OTBOY  3

struct TfLine
  {
   bool   ok;
   int    side;   // 1 = нисходящая (пробой вверх → BUY), -1 = восходящая
   double t1;
   double p1;
   double t2;
   double p2;
  };

struct TfFibo
  {
   bool   ok;
   int    dir;
   double zero;
   double one;
  };

struct TfSignalBar
  {
   bool   ok;
   double extreme;
   double low;
   double high;
   double close;
   long   t;
  };

struct TfCtx
  {
   int    dir;       // куда идёт сделка: 1, -1 или 0
   double price;
   long   now;
   bool   stopFibo1; // стоп за началом движения, а не за свечой
   double atr30;
   bool   freshM5;
   bool   freshM30;
   bool   freshH4;
   bool   noRetest;  // выключенные виды входа
   bool   noFibo;
   bool   noProboy;
   bool   noOtboy;
  };

struct TfFound
  {
   bool   ok;
   int    kind;
   int    dir;
   double sl;
   double tp;
   long   t;
  };

double TfLineAt(const TfLine &line, const double t) { return line.p1 + ((line.p2 - line.p1) / (line.t2 - line.t1)) * (t - line.t1); }

TfLine TfFindLine(const BkBar &h4[], const int side)
  {
   TfLine line;
   line.ok = false;
   line.side = side;
   int n = ArraySize(h4);
   int from = MathMax(0, n - TF_LINE_LOOKBACK);
   BkSwing pts[];
   BkSwings(h4, from, n, side > 0, 2, pts);
   for(int i = ArraySize(pts) - 1; i >= 1; i--)
     {
      for(int j = MathMax(0, i - TF_LINE_MAX_BACK); j < i; j++)
        {
         if(side > 0 ? !(pts[j].price > pts[i].price) : !(pts[j].price < pts[i].price)) continue;
         if(pts[i].index - pts[j].index < TF_LINE_MIN_SPAN) continue;
         double slope = (pts[i].price - pts[j].price) / (pts[i].index - pts[j].index);
         bool clean = true;
         for(int k = pts[j].index + 1; k < pts[i].index && clean; k++)
           {
            double level = pts[j].price + slope * (k - pts[j].index);
            clean = side > 0 ? h4[from + k].c <= level : h4[from + k].c >= level;
           }
         if(!clean) continue;
         line.ok = true;
         line.t1 = (double)pts[j].t;
         line.p1 = pts[j].price;
         line.t2 = (double)pts[i].t;
         line.p2 = pts[i].price;
         return line;
        }
     }
   return line;
  }

//--- Фибо в «пространстве BUY»: последняя вершина M30 — новый максимум
TfFibo TfFiboBuy(const BkBar &a[], const double atr)
  {
   TfFibo r;
   r.ok = false;
   int n = ArraySize(a);
   int from = MathMax(0, n - TF_FIBO_LOOKBACK);
   BkSwing highs[];
   BkSwings(a, from, n, true, 3, highs);
   int h = ArraySize(highs);
   if(h < 2) return r;
   BkSwing top = highs[h - 1];
   BkSwing before = highs[h - 2];
   if(!(top.price > before.price) || top.index < (n - from) - TF_FIBO_MAX_AGE) return r;
   double low = a[from + before.index].l;
   for(int i = before.index; i <= top.index; i++) low = MathMin(low, a[from + i].l);
   if(top.price - low < TF_FIBO_MIN_ATR * atr) return r;
   for(int i = from + top.index + 1; i < n; i++)
      if(a[i].l < low) return r;            // цена уже ушла под начало движения
   double zero = top.price;
   for(int i = from + top.index + 1; i < n; i++) zero = MathMax(zero, a[i].h);
   r.ok = true;
   r.zero = zero;
   r.one = low;
   return r;
  }

TfFibo TfFindFibo(const BkBar &m30[], const int dir)
  {
   double atr = BkAtrN(m30, ArraySize(m30), 14);
   TfFibo r;
   r.ok = false;
   if(atr <= 0.0) return r;
   if(dir > 0)
     {
      r = TfFiboBuy(m30, atr);
      r.dir = dir;
      return r;
     }
   BkBar m[];
   BkMirror(m30, m);
   r = TfFiboBuy(m, atr);
   r.dir = dir;
   if(r.ok)
     {
      r.zero = -r.zero;
      r.one = -r.one;
     }
   return r;
  }

double TfFiboLevel(const TfFibo &f, const double ratio) { return f.zero - ratio * (f.zero - f.one); }

//--- свечная фигура, законченная последней свечой
TfSignalBar TfSignal(const BkBar &closed[], const int dir)
  {
   TfSignalBar r;
   r.ok = false;
   int n = ArraySize(closed);
   if(n < 20) return r;
   BkBar view[];
   if(dir > 0)
     {
      ArrayResize(view, n);
      for(int k = 0; k < n; k++) view[k] = closed[k];
     }
   else BkMirror(closed, view);
   int i = n - 1;
   BkShape found = ZsShapeAt(view, i);
   if(!found.ok) return r;
   double atr = BkAtrN(view, n, 14);
   double low = view[i].l;
   double high = view[i].h;
   for(int k = i - found.span + 1; k <= i; k++)
     {
      low = MathMin(low, view[k].l);
      high = MathMax(high, view[k].h);
     }
   if(high - low < TF_PATTERN_ATR * atr) return r;
   r.ok = true;
   r.extreme = dir > 0 ? low : -low;
   r.low = closed[i].l;
   r.high = closed[i].h;
   r.close = closed[i].c;
   r.t = closed[i].t;
   return r;
  }

//--- ближайшая зона впереди по направлению; 0 = нет
double TfTarget(const BkZone &zones[], const double price, const int dir)
  {
   bool has = false;
   double best = 0.0;
   for(int i = 0; i < ArraySize(zones); i++)
     {
      if(dir > 0 && zones[i].bottom > price && (!has || zones[i].bottom < best))
        {
         best = zones[i].bottom;
         has = true;
        }
      if(dir < 0 && zones[i].top < price && (!has || zones[i].top > best))
        {
         best = zones[i].top;
         has = true;
        }
     }
   return has ? best : 0.0;
  }

bool TfBrokenAt(const TfLine &line, const BkBar &c, const double atr30)
  {
   double level = TfLineAt(line, c.t + TF_M30);
   return line.side > 0 ? c.c > level + TF_BREAK_ATR * atr30 : c.c < level - TF_BREAK_ATR * atr30;
  }

bool TfReturnedAt(const TfLine &line, const BkBar &c, const double atr30)
  {
   double level = TfLineAt(line, c.t + TF_M30);
   return line.side > 0 ? c.c < level - TF_RETURN_ATR * atr30 : c.c > level + TF_RETURN_ATR * atr30;
  }

//--- подтверждённый пробой: номер второй (подтверждающей) свечи или -1
int TfConfirmedBreak(const TfLine &line, const BkBar &m30[], const double atr30)
  {
   int n = ArraySize(m30);
   int from = MathMax(1, n - TF_BREAK_LOOKBACK);
   for(int j = n - 2; j >= from; j--)
     {
      if(!TfBrokenAt(line, m30[j], atr30) || !TfBrokenAt(line, m30[j + 1], atr30) || TfBrokenAt(line, m30[j - 1], atr30)) continue;
      for(int k = j; k < n; k++)
         if(TfReturnedAt(line, m30[k], atr30)) return -1;    // ложный пробой
      return j + 1;
     }
   return -1;
  }

bool TfAllowed(const TfCtx &x, const int kind)
  {
   if(kind == TF_RETEST) return !x.noRetest;
   if(kind == TF_FIBO) return !x.noFibo;
   if(kind == TF_PROBOY) return !x.noProboy;
   return !x.noOtboy;
  }

TfFound TfFinish(const TfCtx &x, const int kind, const int dir, const double candleStop, const double base, const double target, const long t)
  {
   TfFound r;
   r.ok = false;
   double sl = x.stopFibo1 ? base - dir * TF_STOP_ATR * x.atr30 : candleStop;
   double risk = dir * (x.price - sl);
   if(target == 0.0 || risk <= 0.0) return r;
   double reward = dir * (target - x.price);
   if(reward / risk < ZS_MIN_RR) return r;
   r.ok = true;
   r.kind = kind;
   r.dir = dir;
   r.sl = sl;
   r.tp = target;
   r.t = t;
   return r;
  }

double TfLastTwo(const BkBar &m5[], const int dir)
  {
   int n = ArraySize(m5);
   double v = dir > 0 ? m5[n - 1].l : m5[n - 1].h;
   if(n > 1) v = dir > 0 ? MathMin(v, m5[n - 2].l) : MathMax(v, m5[n - 2].h);
   return v;
  }

double TfDayBase(const BkBar &m30[], const int dir)
  {
   int n = ArraySize(m30);
   double v = dir > 0 ? m30[n - 1].l : m30[n - 1].h;
   for(int i = MathMax(0, n - TF_BASE_LOOKBACK); i < n; i++) v = dir > 0 ? MathMin(v, m30[i].l) : MathMax(v, m30[i].h);
   return v;
  }

//--- только что закрывшаяся свеча-сигнал: M5, M30 или H4
TfSignalBar TfFreshSignal(const TfCtx &x, const BkBar &m5[], const BkBar &m30[], const BkBar &h4[], const int dir)
  {
   if(x.freshM5)
     {
      TfSignalBar s5 = TfSignal(m5, dir);
      if(s5.ok) return s5;
     }
   if(x.freshM30)
     {
      TfSignalBar s30 = TfSignal(m30, dir);
      if(s30.ok) return s30;
     }
   if(x.freshH4) return TfSignal(h4, dir);
   TfSignalBar none;
   none.ok = false;
   return none;
  }

TfFound TfDetectFibo(const TfCtx &x, const TfFibo &fibo, const BkZone &zones[], const BkBar &m5[], const BkBar &m30[], const BkBar &h4[])
  {
   TfFound none;
   none.ok = false;
   int dir = x.dir;
   if(dir == 0 || !fibo.ok || fibo.dir != dir) return none;
   TfSignalBar sig = TfFreshSignal(x, m5, m30, h4, dir);
   if(!sig.ok) return none;
   bool reachedHalf = dir * (dir > 0 ? sig.low : sig.high) <= dir * TfFiboLevel(fibo, 0.5);
   bool holds = dir * sig.close >= dir * TfFiboLevel(fibo, 0.786);
   if(!reachedHalf || !holds) return none;
   double target = TfTarget(zones, x.price, dir);
   if(target == 0.0 && dir * (fibo.zero - x.price) > 0.0) target = fibo.zero;
   return TfFinish(x, TF_FIBO, dir, sig.extreme, fibo.one, target, sig.t);
  }

TfFound TfDetectLine(const TfCtx &x, const TfLine &line, const BkZone &zones[], const BkBar &m5[], const BkBar &m30[], const BkBar &h4[])
  {
   TfFound none;
   none.ok = false;
   int n = ArraySize(m30);
   if(n < 20) return none;
   int breakDir = line.side > 0 ? 1 : -1;
   int withTrend = -breakDir;
   int broken = TfConfirmedBreak(line, m30, x.atr30);
   double nowLevel = TfLineAt(line, x.now);

   if(broken >= 0)
     {
      double level = TfLineAt(line, m30[broken].t + TF_M30);
      if(broken < n - 1)     // РЕТЕСТ: возврат к линии и свеча у неё
        {
         TfSignalBar sig = TfFreshSignal(x, m5, m30, h4, breakDir);
         if(sig.ok)
           {
            bool near = breakDir * (breakDir > 0 ? sig.low : sig.high) <= breakDir * nowLevel + TF_TOUCH_ATR * x.atr30 && breakDir * sig.close >= breakDir * nowLevel - TF_TOUCH_ATR * x.atr30;
            if(near)
              {
               TfFound r = TfFinish(x, TF_RETEST, breakDir, sig.extreme, TfDayBase(m30, breakDir), TfTarget(zones, x.price, breakDir), sig.t);
               if(r.ok) return r;
              }
           }
        }
      if(broken == n - 1 && x.freshM30 && ArraySize(m5) > 0)     // ПРОБОЙ у зоны: вход сразу
        {
         bool nearZone = false;
         for(int i = 0; i < ArraySize(zones) && !nearZone; i++)
            nearZone = zones[i].bottom - TF_NEAR_ZONE_ATR * x.atr30 <= level && level <= zones[i].top + TF_NEAR_ZONE_ATR * x.atr30;
         if(nearZone) return TfFinish(x, TF_PROBOY, breakDir, TfLastTwo(m5, breakDir), TfDayBase(m30, breakDir), TfTarget(zones, x.price, breakDir), m30[broken].t);
        }
      return none;
     }

   // ОТБОЙ: пробоя нет, цена тронула линию со стороны тренда и свеча отскочила
   for(int i = MathMax(0, n - 8); i < n; i++)
      if(TfBrokenAt(line, m30[i], x.atr30)) return none;
   TfSignalBar sig = TfFreshSignal(x, m5, m30, h4, withTrend);
   if(!sig.ok) return none;
   double near = withTrend * (withTrend > 0 ? sig.low : sig.high);
   if(!(near <= withTrend * nowLevel + TF_TOUCH_ATR * x.atr30 && near >= withTrend * nowLevel - 2 * TF_TOUCH_ATR * x.atr30)) return none;
   if(withTrend < 0 ? sig.close > nowLevel + TF_TOUCH_ATR * x.atr30 : sig.close < nowLevel - TF_TOUCH_ATR * x.atr30) return none;
   return TfFinish(x, TF_OTBOY, withTrend, sig.extreme, TfDayBase(m30, withTrend), TfTarget(zones, x.price, withTrend), sig.t);
  }

//--- весь анализ: лучший вход сейчас. m5, m30, h4 — закрытые свечи
TfFound TfDetect(const BkBar &m5[], const BkBar &m30[], const BkBar &h4[], TfCtx &x, BkZone &zones[], TfLine &lines[])
  {
   TfFound best;
   best.ok = false;
   best.kind = 9;
   int n30 = ArraySize(m30);
   double atr30 = BkAtrN(m30, n30, 14);
   x.atr30 = atr30;
   int trend = ZsTrend(h4);
   TfLine down = TfFindLine(h4, 1);
   TfLine up = TfFindLine(h4, -1);
   ArrayResize(lines, 0);
   int count = 0;
   if(down.ok)
     {
      ArrayResize(lines, count + 1);
      lines[count] = down;
      count++;
     }
   if(up.ok)
     {
      ArrayResize(lines, count + 1);
      if(count > 0 && up.t2 > down.t2)
        {
         lines[count] = lines[0];
         lines[0] = up;
        }
      else lines[count] = up;
      count++;
     }
   int latestDir = 0;
   long latestTime = 0;
   for(int i = 0; i < count; i++)
     {
      int at = atr30 > 0.0 && n30 > 20 ? TfConfirmedBreak(lines[i], m30, atr30) : -1;
      if(at >= 0 && (latestDir == 0 || m30[at].t > latestTime))
        {
         latestTime = m30[at].t;
         latestDir = lines[i].side;
        }
     }
   x.dir = latestDir != 0 ? latestDir : trend;
   ZsFindZones(m30, zones);
   if(n30 < 40 || ArraySize(m5) < 20) return best;
   for(int i = 0; i < count; i++)
     {
      TfFound r = TfDetectLine(x, lines[i], zones, m5, m30, h4);
      if(r.ok && r.kind < best.kind && TfAllowed(x, r.kind)) best = r;
     }
   if(x.dir != 0)
     {
      TfFibo fibo = TfFindFibo(m30, x.dir);
      TfFound f = TfDetectFibo(x, fibo, zones, m5, m30, h4);
      if(f.ok && f.kind < best.kind && TfAllowed(x, f.kind)) best = f;
     }
   return best;
  }

#endif
