//+------------------------------------------------------------------+
//|                                       BrokerKillers_ZonaSham.mq5 |
//|  Советник «Зона + Свеча» (Zona + Sham): тренд, зоны поддержки и   |
//|  сопротивления и свеча у зоны. Повторяет                           |
//|  packages/strategy-engine/src/zonaSham.ts.                         |
//+------------------------------------------------------------------+
//
// Тренд: дневные свечи (последние 60), две последние вершины и две последние впадины: обе выше = ВВЕРХ,
//   обе ниже = ВНИЗ, иначе БОКОВИК. Покупка не берётся против тренда ВНИЗ, продажа против ВВЕРХ.
// Зоны: на 30-минутных свечах по ТЕЛАМ свечей. Вершины/впадины (фрактал), точки в пределах 0.6 ATR
//   объединяются в прямоугольник (минимум 2 касания) либо пробитый импульсом уровень (1 касание).
//   Глобальные зоны: последние 300 свечей, локальные: последние 48.
// Свечи-сигналы (покупка; продажа зеркально): молот, перевёрнутый молот, бычье поглощение, бычье харами,
//   просвет в облаках, утренняя звезда доджи, бычий пинцет, три белых солдата.
// Варианты входа (включаются отдельно):
//   1. ДНЕВНОЙ (M30): цена пришла в зону, закрылась свеча-сигнал, вход сразу после её закрытия.
//      Стоп = экстремум свечи-сигнала, цель = ближайшая зона с другой стороны (не меньше 1.5 стопа).
//   2. СКАЛЬП по касанию: цена коснулась зоны, вход сразу; стоп за дальним краем зоны + 0.15 ATR(M30).
//      Не входит против сильной последней 5-минутной свечи; одну зону не берёт повторно 2 часа.
//   3. СКАЛЬП со свечой (M5): на 5-минутках у зоны закрылась свеча-сигнал, вход сразу.
// Одна позиция одновременно. Новостей в советнике нет (на сайте входы блокирует календарь) —
// на важные новости советник стоит выключить вручную.
//
#property copyright "Brokers Killers"
#property version   "1.00"
#property description "Зона + Свеча: тренд по дням, зоны на M30, свечи-сигналы; дневной вход, скальп по касанию и скальп со свечой."

#include <Trade\Trade.mqh>

input group "Варианты входа"
input bool            InpDay             = true;       // Дневной (M30): свеча-сигнал у зоны
input bool            InpScalpTouch      = true;       // Скальп по касанию зоны
input bool            InpScalpCandle     = true;       // Скальп со свечой на M5
input bool            InpAllowBuy        = true;       // Разрешить BUY
input bool            InpAllowSell       = true;       // Разрешить SELL

input group "Торговля"
input double          InpFixedLot        = 0.10;       // Фиксированный лот (если риск = 0)
input double          InpRiskPercent     = 0.0;        // Риск на сделку, % от баланса (0 = фикс. лот)
input ulong           InpMagic           = 20261221;   // Magic number
input uint            InpDeviation       = 30;         // Допустимое проскальзывание, пунктов
input string          InpComment         = "BK ZonaSham"; // Комментарий к сделкам

input group "Отображение"
input bool            InpDrawZones       = true;       // Рисовать зоны на графике
input bool            InpShowPanel       = true;       // Показывать статус в углу графика
input bool            InpDumpDebug       = false;      // Писать свечи и зоны в файл MQL5\\Files\\ZonaSham_dump.txt (для сверки с сайтом)

//--- константы стратегии
#define ZS_STRENGTH        3
#define GLOBAL_LOOKBACK    300
#define LOCAL_LOOKBACK     48
#define CLUSTER_ATR        0.6
#define ZONE_MIN_ATR       0.2
#define BROKEN_ATR         1.0
#define ATR_PERIOD         14
#define ZS_MIN_RR          1.5
#define FILL_RR            1.2
#define SCALP_BUFFER_ATR   0.15
#define PATTERN_MIN_ATR    0.5
#define SCALP_COOLDOWN_SEC 7200
#define DAILY_LOOKBACK     60
#define OBJ_PREFIX         "BKZS_"

enum { SHAPE_HAMMER = 0, SHAPE_INVERTED, SHAPE_ENGULFING, SHAPE_HARAMI, SHAPE_PIERCING, SHAPE_DOJISTAR, SHAPE_TWEEZER, SHAPE_SOLDIERS };
enum { TREND_RANGE = 0, TREND_UP = 1, TREND_DOWN = -1 };

struct Bar    { datetime t; double o; double h; double l; double c; };
struct Zone   { double top; double bottom; int touches; datetime since; int scope; bool broken; };
struct Swing  { int index; datetime t; double extreme; double body; };
struct Pt     { double body; double extreme; int index; datetime t; int side; };
struct Setup  { int variant; int dir; datetime signalTime; double entry; double sl; double tp; Zone zone; bool candle; int shape; double rr; };

CTrade   g_trade;
Bar      g_m30[];
Bar      g_d1[];
Zone     g_zones[];
int      g_trend = TREND_RANGE;
double   g_atr30 = 0.0;
datetime g_lastM30 = 0;
datetime g_lastM5 = 0;
double   g_prev = 0.0;
string   g_lastScalpKey = "";
datetime g_lastScalpTime = 0;
datetime g_lastTry = 0;

//+------------------------------------------------------------------+
//| Вспомогательные функции для свечей                                |
//+------------------------------------------------------------------+
double Body(const Bar &x)        { return MathAbs(x.c - x.o); }
double Rng(const Bar &x)         { return x.h - x.l; }
double UpperShadow(const Bar &x) { return x.h - MathMax(x.o, x.c); }
double LowerShadow(const Bar &x) { return MathMin(x.o, x.c) - x.l; }

void Mirror(const Bar &src[], Bar &dst[])
  {
   int n = ArraySize(src);
   ArrayResize(dst, n);
   for(int i = 0; i < n; i++)
     {
      dst[i].t = src[i].t;
      dst[i].o = -src[i].o;
      dst[i].h = -src[i].l;
      dst[i].l = -src[i].h;
      dst[i].c = -src[i].c;
     }
  }

Zone FlipZone(const Zone &z)
  {
   Zone r = z;
   r.top = -z.bottom;
   r.bottom = -z.top;
   return r;
  }

void FlipZones(const Zone &src[], Zone &dst[])
  {
   int n = ArraySize(src);
   ArrayResize(dst, n);
   for(int i = 0; i < n; i++) dst[i] = FlipZone(src[i]);
  }

void Slice(const Bar &src[], int from, Bar &dst[])
  {
   int n = ArraySize(src);
   if(from < 0) from = 0;
   ArrayResize(dst, MathMax(0, n - from));
   for(int i = from; i < n; i++) dst[i - from] = src[i];
  }

double ZsAtr(const Bar &a[], int period = ATR_PERIOD)
  {
   int n = ArraySize(a);
   int from = MathMax(1, n - period);
   double sum = 0.0;
   for(int i = from; i < n; i++)
     {
      double prev = a[i - 1].c;
      sum += MathMax(a[i].h - a[i].l, MathMax(MathAbs(a[i].h - prev), MathAbs(a[i].l - prev)));
     }
   return n > from ? sum / (n - from) : 0.0;
  }

//--- вершины (high=true) или впадины по фракталу в strength свечей
void Swings(const Bar &a[], bool high, int strength, Swing &out[])
  {
   int n = ArraySize(a);
   ArrayResize(out, 0);
   for(int j = strength; j + strength < n; j++)
     {
      double v = high ? a[j].h : a[j].l;
      bool pivot = true;
      for(int m = 1; m <= strength && pivot; m++)
        {
         if(high) { if(!(v > a[j - m].h && v >= a[j + m].h)) pivot = false; }
         else     { if(!(v < a[j - m].l && v <= a[j + m].l)) pivot = false; }
        }
      if(!pivot) continue;
      int k = ArraySize(out);
      ArrayResize(out, k + 1);
      out[k].index = j;
      out[k].t = a[j].t;
      out[k].extreme = v;
      out[k].body = high ? MathMax(a[j].o, a[j].c) : MathMin(a[j].o, a[j].c);
     }
  }

//+------------------------------------------------------------------+
//| Зоны и тренд                                                      |
//+------------------------------------------------------------------+
void ZonesOf(const Bar &all[], int scope, double atr, int strength, Zone &out[])
  {
   ArrayResize(out, 0);
   int n = ArraySize(all);
   int lb = scope == 0 ? GLOBAL_LOOKBACK : LOCAL_LOOKBACK;
   Bar r[];
   Slice(all, n - lb, r);
   int m = ArraySize(r);
   if(atr <= 0.0 || m < 2 * strength + 2) return;
   Swing hs[], ls[];
   Swings(r, true, strength, hs);
   Swings(r, false, strength, ls);
   int np = ArraySize(hs) + ArraySize(ls);
   Pt pts[];
   ArrayResize(pts, np);
   int k = 0;
   for(int i = 0; i < ArraySize(hs); i++) { pts[k].body = hs[i].body; pts[k].extreme = hs[i].extreme; pts[k].index = hs[i].index; pts[k].t = hs[i].t; pts[k].side = 1; k++; }
   for(int i = 0; i < ArraySize(ls); i++) { pts[k].body = ls[i].body; pts[k].extreme = ls[i].extreme; pts[k].index = ls[i].index; pts[k].t = ls[i].t; pts[k].side = -1; k++; }
   // сортировка вставками по телу
   for(int i = 1; i < np; i++)
     {
      Pt x = pts[i];
      int j = i - 1;
      while(j >= 0 && pts[j].body > x.body) { pts[j + 1] = pts[j]; j--; }
      pts[j + 1] = x;
     }
   int i = 0;
   while(i < np)
     {
      int j = i + 1;
      // от первой точки группы, чтобы цепочка близких точек не выросла в огромную зону
      while(j < np && pts[j].body - pts[i].body <= CLUSTER_ATR * atr) j++;
      int g = j - i;
      bool broken = false;
      if(g < 2)
        {
         Pt p = pts[i];
         for(int q = p.index + 1; q < m && !broken; q++)
            broken = (p.side == 1) ? (r[q].c >= p.extreme + BROKEN_ATR * atr) : (r[q].c <= p.extreme - BROKEN_ATR * atr);
         if(!broken) { i = j; continue; }
        }
      double pad = MathMax(0.0, ZONE_MIN_ATR * atr - (pts[j - 1].body - pts[i].body)) / 2.0;
      datetime since = pts[i].t;
      for(int q = i; q < j; q++) since = (datetime)MathMin((double)since, (double)pts[q].t);
      int z = ArraySize(out);
      ArrayResize(out, z + 1);
      out[z].bottom = pts[i].body - pad;
      out[z].top = pts[j - 1].body + pad;
      out[z].touches = g;
      out[z].since = since;
      out[z].scope = scope;
      out[z].broken = broken;
      i = j;
     }
  }

void FindZones(const Bar &m30[], Zone &out[])
  {
   double atr = ZsAtr(m30);
   Zone global[], local[];
   ZonesOf(m30, 0, atr, ZS_STRENGTH, global);
   ZonesOf(m30, 1, atr, 2, local);
   ArrayResize(out, 0);
   for(int i = 0; i < ArraySize(global); i++) { int k = ArraySize(out); ArrayResize(out, k + 1); out[k] = global[i]; }
   for(int i = 0; i < ArraySize(local); i++)
     {
      bool inside = false;
      for(int j = 0; j < ArraySize(global) && !inside; j++)
         if(local[i].bottom <= global[j].top && local[i].top >= global[j].bottom) inside = true;
      if(inside) continue;
      int k = ArraySize(out);
      ArrayResize(out, k + 1);
      out[k] = local[i];
     }
   int n = ArraySize(out);
   for(int i = 1; i < n; i++)
     {
      Zone x = out[i];
      int j = i - 1;
      while(j >= 0 && out[j].bottom > x.bottom) { out[j + 1] = out[j]; j--; }
      out[j + 1] = x;
     }
  }

int FindTrend(const Bar &d1[])
  {
   Bar r[];
   Slice(d1, ArraySize(d1) - DAILY_LOOKBACK, r);
   Swing hs[], ls[];
   Swings(r, true, 2, hs);
   Swings(r, false, 2, ls);
   int nh = ArraySize(hs), nl = ArraySize(ls);
   if(nh < 2 || nl < 2) return TREND_RANGE;
   bool upHighs = hs[nh - 1].extreme > hs[nh - 2].extreme;
   bool upLows = ls[nl - 1].extreme > ls[nl - 2].extreme;
   if(upHighs && upLows) return TREND_UP;
   if(!upHighs && !upLows) return TREND_DOWN;
   return TREND_RANGE;
  }

bool TrendAllows(int dir) { return dir > 0 ? g_trend != TREND_DOWN : g_trend != TREND_UP; }

//+------------------------------------------------------------------+
//| Свечи-сигналы (в пространстве BUY; для SELL свечи зеркалятся)     |
//+------------------------------------------------------------------+
bool AtFallLow(const Bar &a[], int i)
  {
   if(i < 5) return true;
   double mn = a[i - 5].l;
   for(int k = i - 5; k < i; k++) mn = MathMin(mn, a[k].l);
   return a[i].l <= mn + 0.1 * Rng(a[i]);
  }

bool ShapeAt(const Bar &a[], int i, int &shape, int &span)
  {
   if(i < 1) return false;
   Bar c = a[i];
   Bar p = a[i - 1];
   bool hasPP = i >= 2;
   Bar pp = a[hasPP ? i - 2 : i - 1];
   if(Rng(c) <= 0.0) return false;
   bool up = c.c > c.o;
   bool prevDown = p.c < p.o;
   if(hasPP && pp.c < pp.o && Body(pp) >= 0.5 * Rng(pp) && Body(p) <= 0.1 * Rng(p) && up && c.c > (pp.o + pp.c) / 2.0)
     { shape = SHAPE_DOJISTAR; span = 3; return true; }
   if(hasPP && up && p.c > p.o && pp.c > pp.o && Body(c) >= 0.5 * Rng(c) && Body(p) >= 0.5 * Rng(p) && Body(pp) >= 0.5 * Rng(pp)
      && c.c > p.c && p.c > pp.c && c.o >= p.o && c.o <= p.c && p.o >= pp.o && p.o <= pp.c)
     { shape = SHAPE_SOLDIERS; span = 3; return true; }
   if(prevDown && up && c.o <= p.c + 0.05 * Body(p) && c.c >= p.o && Body(c) > Body(p))
     { shape = SHAPE_ENGULFING; span = 2; return true; }
   if(prevDown && Body(p) >= 0.5 * Rng(p) && c.c >= c.o && MathMax(c.o, c.c) <= p.o && MathMin(c.o, c.c) >= p.c && Body(c) <= 0.6 * Body(p))
     { shape = SHAPE_HARAMI; span = 2; return true; }
   if(LowerShadow(c) >= 2 * Body(c) && LowerShadow(c) >= 2 * UpperShadow(c) && UpperShadow(c) <= 0.25 * Rng(c) && AtFallLow(a, i))
     { shape = SHAPE_HAMMER; span = 1; return true; }
   if(UpperShadow(c) >= 2 * Body(c) && UpperShadow(c) >= 2 * LowerShadow(c) && LowerShadow(c) <= 0.25 * Rng(c) && AtFallLow(a, i))
     { shape = SHAPE_INVERTED; span = 1; return true; }
   if(prevDown && Body(p) >= 0.5 * Rng(p) && up && c.o <= p.c + 0.1 * Body(p) && c.c > (p.o + p.c) / 2.0 && c.c < p.o)
     { shape = SHAPE_PIERCING; span = 2; return true; }
   if(prevDown && up && Body(p) >= 0.3 * Rng(p) && Body(c) >= 0.3 * Rng(c) && MathAbs(c.l - p.l) <= 0.1 * MathMax(Rng(p), Rng(c))
      && MathAbs(c.o - p.c) <= 0.25 * MathMax(Body(p), Body(c)) && c.c > p.c)
     { shape = SHAPE_TWEEZER; span = 2; return true; }
   return false;
  }

//--- ближайшая зона над ценой (по нижней границе); false, если нет
bool Above(const Zone &zones[], double price, Zone &out)
  {
   bool found = false;
   for(int i = 0; i < ArraySize(zones); i++)
     {
      if(!(zones[i].bottom > price)) continue;
      if(!found || zones[i].bottom < out.bottom) { out = zones[i]; found = true; }
     }
   return found;
  }

//--- нижняя граница размаха сигнала и проверка размера
bool SpanOk(const Bar &a[], int i, int span, double atr, double &low)
  {
   low = a[i].l;
   double high = a[i].h;
   for(int k = i - span + 1; k <= i; k++) { low = MathMin(low, a[k].l); high = MathMax(high, a[k].h); }
   if(high - low < PATTERN_MIN_ATR * atr) return false;
   if(a[i].c <= a[i].o - 0.5 * Rng(a[i])) return false;
   return true;
  }

//--- зона, к которой пришла цена сверху и не закрылась за ней (выбирается с наибольшим верхом)
bool PickZone(const Bar &a[], int i, int span, int lookBefore, const Zone &zones[], double low, double reach, Zone &out)
  {
   bool found = false;
   int from = MathMax(0, i - span - lookBefore);
   int to = i - span;
   for(int zi = 0; zi < ArraySize(zones); zi++)
     {
      Zone z = zones[zi];
      if(!(low <= z.top && a[i].c > z.bottom && a[i].c < z.top + reach)) continue;
      bool cameFromAbove = false;
      for(int k = from; k <= to && !cameFromAbove; k++) cameFromAbove = a[k].c > z.top;
      if(!cameFromAbove) continue;
      if(!found || z.top > out.top) { out = z; found = true; }
     }
   return found;
  }

//--- ДНЕВНОЙ вариант в пространстве BUY
bool DayBuy(const Bar &a[], const Zone &zones[], Setup &s)
  {
   int i = ArraySize(a) - 1;
   int shape, span;
   if(!ShapeAt(a, i, shape, span)) return false;
   double atr = ZsAtr(a);
   double low;
   if(!SpanOk(a, i, span, atr, low)) return false;
   Zone zone;
   if(!PickZone(a, i, span, 7, zones, low, 2 * atr, zone)) return false;
   double entry = a[i].c;
   double sl = low;
   Zone next;
   if(!Above(zones, entry, next)) return false;
   double risk = entry - sl;
   if(risk <= 0.0 || (next.bottom - entry) / risk < ZS_MIN_RR) return false;
   s.variant = 0; s.dir = 1; s.signalTime = a[i].t; s.entry = entry; s.sl = sl; s.tp = next.bottom;
   s.zone = zone; s.candle = true; s.shape = shape; s.rr = (next.bottom - entry) / risk;
   return true;
  }

void Unmirror(Setup &s)
  {
   s.dir = -1;
   s.entry = -s.entry;
   s.sl = -s.sl;
   s.tp = -s.tp;
   s.zone = FlipZone(s.zone);
  }

bool DetectDay(const Bar &closed[], const Zone &zones[], Setup &s)
  {
   if(ArraySize(closed) < 40) return false;
   if(DayBuy(closed, zones, s)) return true;
   Bar mir[];
   Zone fz[];
   Mirror(closed, mir);
   FlipZones(zones, fz);
   if(!DayBuy(mir, fz, s)) return false;
   Unmirror(s);
   return true;
  }

//--- СКАЛЬП со свечой на M5 в пространстве BUY
bool ScalpCandleBuy(const Bar &a[], const Zone &zones[], double m30Atr, Setup &s)
  {
   if(ArraySize(a) < 40 || m30Atr <= 0.0) return false;
   int i = ArraySize(a) - 1;
   int shape, span;
   if(!ShapeAt(a, i, shape, span)) return false;
   double atr5 = ZsAtr(a);
   double low;
   if(!SpanOk(a, i, span, atr5, low)) return false;
   Zone zone;
   if(!PickZone(a, i, span, 11, zones, low, 0.5 * m30Atr, zone)) return false;
   double entry = a[i].c;
   Zone next;
   if(!Above(zones, entry, next)) return false;
   double risk = entry - low;
   if(risk <= 0.0 || (next.bottom - entry) / risk < ZS_MIN_RR) return false;
   s.variant = 2; s.dir = 1; s.signalTime = a[i].t; s.entry = entry; s.sl = low; s.tp = next.bottom;
   s.zone = zone; s.candle = true; s.shape = shape; s.rr = (next.bottom - entry) / risk;
   return true;
  }

bool DetectScalpCandle(const Bar &closed5[], const Zone &zones[], double m30Atr, Setup &s)
  {
   if(ScalpCandleBuy(closed5, zones, m30Atr, s)) return true;
   Bar mir[];
   Zone fz[];
   Mirror(closed5, mir);
   FlipZones(zones, fz);
   if(!ScalpCandleBuy(mir, fz, m30Atr, s)) return false;
   Unmirror(s);
   return true;
  }

//--- СКАЛЬП по касанию: цена была вне зоны, теперь внутри, придя с ближней стороны
bool DetectScalpTouch(double prev, double price, const Zone &zones[], double m30Atr, Setup &s)
  {
   if(m30Atr <= 0.0 || MathAbs(price - prev) > m30Atr) return false; // гэп или новостной скачок — не касание
   int buyIdx = -1, sellIdx = -1;
   for(int i = 0; i < ArraySize(zones); i++)
     {
      if(buyIdx < 0 && prev > zones[i].top && price <= zones[i].top && price >= zones[i].bottom) buyIdx = i;
      if(sellIdx < 0 && prev < zones[i].bottom && price >= zones[i].bottom && price <= zones[i].top) sellIdx = i;
     }
   int zi = buyIdx >= 0 ? buyIdx : sellIdx;
   if(zi < 0) return false;
   bool buy = zi == buyIdx;
   Zone zone = zones[zi];
   double sl = buy ? zone.bottom - SCALP_BUFFER_ATR * m30Atr : zone.top + SCALP_BUFFER_ATR * m30Atr;
   double tp = 0.0;
   bool haveTarget = false;
   if(buy)
     {
      Zone next;
      if(Above(zones, price, next)) { tp = next.bottom; haveTarget = true; }
     }
   else
     {
      for(int i = 0; i < ArraySize(zones); i++)
         if(zones[i].top < price && (!haveTarget || zones[i].top > tp)) { tp = zones[i].top; haveTarget = true; }
     }
   double risk = MathAbs(price - sl);
   if(!haveTarget || risk <= 0.0 || MathAbs(tp - price) / risk < ZS_MIN_RR) return false;
   s.variant = 1; s.dir = buy ? 1 : -1; s.signalTime = TimeCurrent(); s.entry = price; s.sl = sl; s.tp = tp;
   s.zone = zone; s.candle = false; s.shape = -1; s.rr = MathAbs(tp - price) / risk;
   return true;
  }

//--- последняя закрытая 5-минутка шла против сделки с телом не меньше половины размаха
bool CandleAgainst(int dir)
  {
   MqlRates r[];
   if(CopyRates(_Symbol, PERIOD_M5, 1, 1, r) != 1) return false;
   double range = r[0].high - r[0].low;
   if(range <= 0.0) return false;
   bool against = dir > 0 ? r[0].close < r[0].open : r[0].close > r[0].open;
   return against && MathAbs(r[0].close - r[0].open) >= 0.5 * range;
  }

string ZoneKey(const Zone &z) { return IntegerToString(z.scope) + ":" + DoubleToString(z.bottom, 5); }

//+------------------------------------------------------------------+
//| Торговля                                                          |
//+------------------------------------------------------------------+
int MyPositions()
  {
   int n = 0;
   for(int i = PositionsTotal() - 1; i >= 0; i--)
     {
      ulong ticket = PositionGetTicket(i);
      if(ticket == 0) continue;
      if(PositionGetString(POSITION_SYMBOL) == _Symbol && (ulong)PositionGetInteger(POSITION_MAGIC) == InpMagic) n++;
     }
   return n;
  }

double NormLots(double lots)
  {
   double step = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_STEP);
   double mn = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_MIN), mx = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_MAX);
   if(step > 0) lots = MathFloor(lots / step) * step;
   return MathMin(mx, MathMax(mn, lots));
  }

double CalcLots(double slDistance)
  {
   if(InpRiskPercent <= 0.0 || slDistance <= 0.0) return NormLots(InpFixedLot);
   double tickSize = SymbolInfoDouble(_Symbol, SYMBOL_TRADE_TICK_SIZE);
   double tickValue = SymbolInfoDouble(_Symbol, SYMBOL_TRADE_TICK_VALUE);
   if(tickSize <= 0.0 || tickValue <= 0.0) return NormLots(InpFixedLot);
   double riskMoney = AccountInfoDouble(ACCOUNT_BALANCE) * InpRiskPercent / 100.0;
   return NormLots(riskMoney / (slDistance / tickSize * tickValue));
  }

//--- открыть сделку по рынку; ограничение 1.2 риска до цели проверяется по реальной цене входа
bool Enter(const Setup &s)
  {
   bool buy = s.dir > 0;
   if(buy && !InpAllowBuy) return false;
   if(!buy && !InpAllowSell) return false;
   double price = buy ? SymbolInfoDouble(_Symbol, SYMBOL_ASK) : SymbolInfoDouble(_Symbol, SYMBOL_BID);
   double risk = buy ? price - s.sl : s.sl - price;
   double reward = buy ? s.tp - price : price - s.tp;
   if(risk <= 0.0 || reward / risk < FILL_RR) return false;
   double sl = NormalizeDouble(s.sl, _Digits);
   double tp = NormalizeDouble(s.tp, _Digits);
   double lots = CalcLots(risk);
   string comment = InpComment + (s.variant == 0 ? " D" : (s.variant == 1 ? " T" : " C"));
   bool ok = buy ? g_trade.Buy(lots, _Symbol, 0.0, sl, tp, comment) : g_trade.Sell(lots, _Symbol, 0.0, sl, tp, comment);
   if(!ok)
     {
      PrintFormat("ZonaSham: открыть %s не удалось: %d %s", buy ? "BUY" : "SELL", g_trade.ResultRetcode(), g_trade.ResultRetcodeDescription());
      return false;
     }
   PrintFormat("ZonaSham [%s]: %s %.2f по %.2f, SL %.2f, TP %.2f, зона %.2f-%.2f", s.variant == 0 ? "дневной" : (s.variant == 1 ? "касание" : "свеча M5"),
               buy ? "BUY" : "SELL", lots, price, sl, tp, s.zone.bottom, s.zone.top);
   return true;
  }

//+------------------------------------------------------------------+
//| Данные                                                            |
//+------------------------------------------------------------------+
bool LoadBars(ENUM_TIMEFRAMES tf, int count, Bar &out[])
  {
   MqlRates r[];
   int got = CopyRates(_Symbol, tf, 1, count, r); // закрытые свечи, старые первыми
   if(got <= 0) return false;
   ArrayResize(out, got);
   for(int i = 0; i < got; i++) { out[i].t = r[i].time; out[i].o = r[i].open; out[i].h = r[i].high; out[i].l = r[i].low; out[i].c = r[i].close; }
   return true;
  }

bool Rebuild()
  {
   if(!LoadBars(PERIOD_M30, GLOBAL_LOOKBACK + 20, g_m30)) return false;
   if(!LoadBars(PERIOD_D1, DAILY_LOOKBACK + 5, g_d1)) return false;
   FindZones(g_m30, g_zones);
   g_trend = FindTrend(g_d1);
   g_atr30 = ZsAtr(g_m30);
   DumpDebug();
   DrawZones();
   return true;
  }

//--- отладка: свечи, зоны, тренд и ATR на момент пересчёта (для сверки с движком сайта)
void DumpDebug()
  {
   if(!InpDumpDebug) return;
   int h = FileOpen("ZonaSham_dump.txt", FILE_WRITE | FILE_TXT | FILE_ANSI);
   if(h == INVALID_HANDLE) return;
   FileWriteString(h, "SYMBOL," + _Symbol + "\r\n");
   FileWriteString(h, "NOW," + IntegerToString((long)TimeCurrent()) + "\r\n");
   FileWriteString(h, "TREND," + IntegerToString(g_trend) + "\r\n");
   FileWriteString(h, "ATR30," + DoubleToString(g_atr30, 8) + "\r\n");
   for(int i = 0; i < ArraySize(g_zones); i++)
      FileWriteString(h, StringFormat("ZONE,%d,%.5f,%.5f,%d,%I64d,%d\r\n", g_zones[i].scope, g_zones[i].bottom, g_zones[i].top, g_zones[i].touches, (long)g_zones[i].since, (int)g_zones[i].broken));
   for(int i = 0; i < ArraySize(g_m30); i++)
      FileWriteString(h, StringFormat("M30,%I64d,%.5f,%.5f,%.5f,%.5f\r\n", (long)g_m30[i].t, g_m30[i].o, g_m30[i].h, g_m30[i].l, g_m30[i].c));
   for(int i = 0; i < ArraySize(g_d1); i++)
      FileWriteString(h, StringFormat("D1,%I64d,%.5f,%.5f,%.5f,%.5f\r\n", (long)g_d1[i].t, g_d1[i].o, g_d1[i].h, g_d1[i].l, g_d1[i].c));
   FileClose(h);
  }

void DrawZones()
  {
   ObjectsDeleteAll(0, OBJ_PREFIX);
   if(!InpDrawZones) return;
   datetime right = TimeCurrent() + 3600 * 12;
   for(int i = 0; i < ArraySize(g_zones); i++)
     {
      string name = OBJ_PREFIX + IntegerToString(i);
      ObjectCreate(0, name, OBJ_RECTANGLE, 0, g_zones[i].since, g_zones[i].top, right, g_zones[i].bottom);
      ObjectSetInteger(0, name, OBJPROP_COLOR, g_zones[i].top < SymbolInfoDouble(_Symbol, SYMBOL_BID) ? clrSeaGreen : clrIndianRed);
      ObjectSetInteger(0, name, OBJPROP_FILL, true);
      ObjectSetInteger(0, name, OBJPROP_BACK, true);
      ObjectSetInteger(0, name, OBJPROP_SELECTABLE, false);
     }
  }

//+------------------------------------------------------------------+
int OnInit()
  {
   g_trade.SetExpertMagicNumber(InpMagic);
   g_trade.SetDeviationInPoints(InpDeviation);
   g_trade.SetTypeFillingBySymbol(_Symbol);
   Rebuild();
   // первая свеча после запуска только запоминается: старый сигнал с опозданием не берём
   g_lastM30 = iTime(_Symbol, PERIOD_M30, 0);
   g_lastM5 = iTime(_Symbol, PERIOD_M5, 0);
   g_prev = SymbolInfoDouble(_Symbol, SYMBOL_BID);
   return(INIT_SUCCEEDED);
  }

void OnDeinit(const int reason)
  {
   ObjectsDeleteAll(0, OBJ_PREFIX);
   Comment("");
  }

void OnTick()
  {
   double bid = SymbolInfoDouble(_Symbol, SYMBOL_BID);
   datetime m30 = iTime(_Symbol, PERIOD_M30, 0);
   datetime m5 = iTime(_Symbol, PERIOD_M5, 0);
   bool newM30 = (m30 != 0 && m30 != g_lastM30);
   bool newM5 = (m5 != 0 && m5 != g_lastM5);
   bool freshDay = newM30 && g_lastM30 != 0;
   bool freshM5 = newM5 && g_lastM5 != 0;

   // история могла не успеть загрузиться при запуске: пробуем раз в минуту
   if(newM30 || (ArraySize(g_m30) < 40 && TimeCurrent() - g_lastTry >= 60))
     {
      g_lastTry = TimeCurrent();
      Rebuild();
     }
   if(newM30) g_lastM30 = m30;
   if(newM5) g_lastM5 = m5;

   bool entered = false;
   bool mayEnter = MyPositions() == 0 && ArraySize(g_zones) > 0;
   Setup s;
   if(mayEnter && InpDay && freshDay)
     {
      if(DetectDay(g_m30, g_zones, s) && TrendAllows(s.dir)) entered = Enter(s);
     }
   if(mayEnter && !entered && InpScalpTouch && g_prev > 0.0)
     {
      if(DetectScalpTouch(g_prev, bid, g_zones, g_atr30, s) && TrendAllows(s.dir) && !CandleAgainst(s.dir)
         && !(g_lastScalpKey == ZoneKey(s.zone) && TimeCurrent() - g_lastScalpTime < SCALP_COOLDOWN_SEC))
        {
         entered = Enter(s);
         if(entered) { g_lastScalpKey = ZoneKey(s.zone); g_lastScalpTime = TimeCurrent(); }
        }
     }
   if(mayEnter && !entered && InpScalpCandle && freshM5)
     {
      Bar c5[];
      if(LoadBars(PERIOD_M5, 60, c5) && DetectScalpCandle(c5, g_zones, g_atr30, s) && TrendAllows(s.dir)
         && !(g_lastScalpKey == "c:" + ZoneKey(s.zone) && TimeCurrent() - g_lastScalpTime < SCALP_COOLDOWN_SEC))
        {
         entered = Enter(s);
         if(entered) { g_lastScalpKey = "c:" + ZoneKey(s.zone); g_lastScalpTime = TimeCurrent(); }
        }
     }
   g_prev = bid;

   if(InpShowPanel)
     {
      string tr = g_trend == TREND_UP ? "вверх" : (g_trend == TREND_DOWN ? "вниз" : "боковик");
      Comment(StringFormat("Зона + Свеча | тренд (дни): %s | зон: %d | ATR M30: %.2f | позиций: %d", tr, ArraySize(g_zones), g_atr30, MyPositions()));
     }
  }
//+------------------------------------------------------------------+
