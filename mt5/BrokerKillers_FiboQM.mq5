//+------------------------------------------------------------------+
//|                                       BrokerKillers_FiboQM.mq5   |
//|  Советник для тестов стратегии Brokers Killers «Fibo QM»          |
//|  (QM + FIBO + OB + IMB). Повторяет логику                         |
//|  packages/strategy-engine/src/fiboQm.ts.                           |
//+------------------------------------------------------------------+
//
// Правила (BUY; SELL — зеркально):
//  1. Нисходящий тренд: последний свинг-хай ниже предыдущего, а минимум после него ниже предыдущего свинг-лоу.
//  2. Одна свеча ломает этот ПОСЛЕДНИЙ свинг-хай (достаточно тени) — первая, кто зашёл выше.
//  3. Фибо: уровень 0 = минимум между свинг-хаем и сломом, уровень 1 = high сломавшей свечи.
//  4. В зоне минимума (свеча минимума + до 3 следующих) нужен молот → Order Block (от high молота до нижней
//     границы тела), и после молота — имбаланс (разрыв из 3 свечей). Без OB и IMB входа нет.
//  5. Вход = уровень 1 (ордер на пробой), SL = уровень 0, TP1 = 1.618 (закрыть половину), TP2 = 2.618.
//  6. После TP1 стоп остатка переносится на цену входа (уровень 1).
//  Сетап снимается, если цена дошла до уровня 0 раньше входа. Новый сетап заменяет старый неисполненный.
//  Одна позиция одновременно; пока позиция открыта, новые сетапы не берутся.
//  Свинги — фракталы по InpSwingStrength свечей с каждой стороны. IMB может сформироваться до двух свечей
//  после сломавшей; если цена за это время уже дошла до уровня 0 или 1 — сетап пропущен.
//
#property copyright "Brokers Killers"
#property version   "1.00"
#property description "Fibo QM (Brokers Killers): слом структуры + Фибо, вход на уровне 1, SL = 0, TP1 1.618 (половина), TP2 2.618."

#include <Trade\Trade.mqh>

//--- входные параметры
input group "Стратегия"
input ENUM_TIMEFRAMES InpTimeframe       = PERIOD_M30; // Таймфрейм анализа (в оригинале M30)
input int             InpSwingStrength   = 2;          // Свечей с каждой стороны для свинга (фрактал)
input int             InpMaxOldLevelAge  = 80;         // Макс. возраст ломаемого свинга, свечей
input int             InpHammerWindow    = 3;          // Свечей после минимума для поиска молота
input int             InpHistoryBars     = 300;        // Сколько закрытых свечей анализировать
input bool            InpAllowBuy        = true;       // Разрешить BUY
input bool            InpAllowSell       = true;       // Разрешить SELL

input group "Торговля"
input double          InpFixedLot        = 0.10;       // Фиксированный лот (если риск = 0)
input double          InpRiskPercent     = 0.0;        // Риск на сделку, % от баланса (0 = фикс. лот)
input bool            InpUsePendingOrders= true;       // Ставить стоп-ордер на уровень 1 (иначе вход по рынку при касании)
input bool            InpPartialAtTP1    = true;       // На TP1 закрывать половину и ставить безубыток
input ulong           InpMagic           = 20261214;   // Magic number
input uint            InpDeviation       = 30;         // Допустимое проскальзывание, пунктов
input string          InpComment         = "BK FiboQM";// Комментарий к сделкам

input group "Отображение"
input bool            InpDrawLevels      = true;       // Рисовать уровни сетапа на графике
input bool            InpShowPanel       = true;       // Показывать статус в углу графика

//--- константы уровней Фибо
#define LVL_50   0.5
#define LVL_618  0.618
#define LVL_TP1  1.618
#define LVL_TP2  2.618
#define OBJ_PREFIX "BKFQM_"

//--- структуры
struct Swing
  {
   int               index;
   double            price;
  };

struct BuyBreak
  {
   int               oldIndex;
   double            oldPrice;
   int               bottomIndex;
   int               hammerIndex;   // -1 = нет молота
   bool              hasImb;
   double            imbTop;
   double            imbBottom;
  };

struct Setup
  {
   int               dir;           // 1 = BUY, -1 = SELL
   datetime          signalTime;    // открытие сломавшей свечи
   datetime          zeroTime;      // свеча уровня 0
   datetime          oldTime;       // сломанный свинг
   double            oldLevel;
   double            l0, l50, l618, l1, tp1, tp2;
   bool              hasOb;
   double            obTop, obBottom;
   datetime          obTime;
   bool              hasImb;
   double            imbTop, imbBottom;
  };

//--- данные свечей (по возрастанию времени, только закрытые)
double   g_o[], g_h[], g_l[], g_c[];
datetime g_t[];
bool     g_mir = false;            // зеркальный режим: SELL ищется кодом BUY

//--- состояние
CTrade   g_trade;
Setup    g_pend;
bool     g_hasPend      = false;
datetime g_lastSignal   = 0;
datetime g_lastBarTime  = 0;
bool     g_posActive    = false;
int      g_posDir       = 0;
double   g_posTp1       = 0;
double   g_posBe        = 0;
double   g_posTp2       = 0;
bool     g_orderFailed  = false;   // брокер отклонил стоп-ордер — входим по рынку при касании
bool     g_tp1Done      = false;
string   g_status       = "Ожидание сетапа";

//+------------------------------------------------------------------+
//| Доступ к свечам с учётом зеркала                                  |
//+------------------------------------------------------------------+
double Hi(const int j) { return g_mir ? -g_l[j] : g_h[j]; }
double Lo(const int j) { return g_mir ? -g_h[j] : g_l[j]; }
double Op(const int j) { return g_mir ? -g_o[j] : g_o[j]; }
double Cl(const int j) { return g_mir ? -g_c[j] : g_c[j]; }

//+------------------------------------------------------------------+
//| Фрактальные свинги, подтверждённые к lastIndex                    |
//+------------------------------------------------------------------+
void SwingPoints(const int lastIndex, const bool high, Swing &out[])
  {
   ArrayResize(out, 0);
   int k = InpSwingStrength;
   for(int j = k; j + k <= lastIndex; j++)
     {
      double v = high ? Hi(j) : Lo(j);
      bool pivot = true;
      for(int m = 1; m <= k && pivot; m++)
        {
         if(high)
           {
            if(!(v > Hi(j - m) && v > Hi(j + m)))
               pivot = false;
           }
         else
           {
            if(!(v < Lo(j - m) && v < Lo(j + m)))
               pivot = false;
           }
        }
      if(pivot)
        {
         int n = ArraySize(out);
         ArrayResize(out, n + 1);
         out[n].index = j;
         out[n].price = v;
        }
     }
  }

//+------------------------------------------------------------------+
//| Молот: нижняя тень >= 2 тел и >= 2 верхних теней                  |
//+------------------------------------------------------------------+
bool IsHammer(const int j)
  {
   double body  = MathAbs(Cl(j) - Op(j));
   double lower = MathMin(Op(j), Cl(j)) - Lo(j);
   double upper = Hi(j) - MathMax(Op(j), Cl(j));
   return lower > 0 && lower >= 2 * body && lower >= 2 * upper;
  }

//+------------------------------------------------------------------+
//| BUY-логика: свеча i первой ломает последний свинг-хай даунтренда? |
//| n — сколько свечей «известно» (для поиска имбаланса)              |
//+------------------------------------------------------------------+
bool FindBuyBreak(const int n, const int i, BuyBreak &res)
  {
   Swing highs[], lows[];
   SwingPoints(i - 1, true, highs);
   SwingPoints(i - 1, false, lows);
   int nh = ArraySize(highs);
   int nl = ArraySize(lows);

   for(int h = nh - 1; h >= 1; h--)
     {
      int    oldIdx = highs[h].index;
      double oldPx  = highs[h].price;
      if(i - oldIdx > InpMaxOldLevelAge)
         break;
      if(!(Hi(i) > oldPx))
         continue;
      // свеча i должна быть первой, чья тень выше уровня
      bool first = true;
      for(int m = oldIdx + 1; m < i && first; m++)
         if(Hi(m) > oldPx)
            first = false;
      if(!first)
         continue;
      // минимум между свингом и сломом
      int bottom = oldIdx + 1;
      for(int m = oldIdx + 2; m <= i; m++)
         if(Lo(m) < Lo(bottom))
            bottom = m;
      // свинг должен быть ПОСЛЕДНИМ хаем перед минимумом
      bool later = false;
      for(int s = 0; s < nh && !later; s++)
         if(highs[s].index > oldIdx && highs[s].index < bottom)
            later = true;
      if(later)
         continue;
      // даунтренд: ниже предыдущий хай, затем ниже минимум
      int priorLow = -1;
      for(int s = nl - 1; s >= 0; s--)
         if(lows[s].index < oldIdx)
           {
            priorLow = s;
            break;
           }
      if(!(highs[h - 1].price > oldPx) || priorLow < 0 || !(Lo(bottom) < lows[priorLow].price))
         continue;

      // молот в зоне минимума
      int hammer = -1;
      int hEnd = MathMin(i, bottom + InpHammerWindow);
      for(int m = bottom; m <= hEnd && hammer < 0; m++)
         if(IsHammer(m))
            hammer = m;
      // имбаланс: первый разрыв из 3 свечей от молота и позже (до сломавшей свечи)
      res.hasImb = false;
      if(hammer >= 0)
        {
         for(int s = hammer; s <= i && s + 2 < n && !res.hasImb; s++)
            if(Lo(s + 2) > Hi(s))
              {
               res.hasImb    = true;
               res.imbTop    = Lo(s + 2);
               res.imbBottom = Hi(s);
              }
        }
      res.oldIndex    = oldIdx;
      res.oldPrice    = oldPx;
      res.bottomIndex = bottom;
      res.hammerIndex = hammer;
      return true;
     }
   return false;
  }

//+------------------------------------------------------------------+
//| Сетап со сломавшей свечой i среди первых n закрытых свечей         |
//+------------------------------------------------------------------+
bool DetectSetup(const int n, const int i, Setup &s)
  {
   if(i < 0 || i >= n)
      return false;
   BuyBreak b;
   int dir = 1;
   g_mir = false;
   bool found = FindBuyBreak(n, i, b);
   if(!found)
     {
      g_mir = true;
      found = FindBuyBreak(n, i, b);
      g_mir = false;
      if(!found)
         return false;
      dir = -1;
     }
   bool buy = dir == 1;
   int  bot = b.bottomIndex;

   s.dir        = dir;
   s.signalTime = g_t[i];
   s.zeroTime   = g_t[bot];
   s.oldTime    = g_t[b.oldIndex];
   s.oldLevel   = buy ? b.oldPrice : -b.oldPrice;
   double zero  = buy ? g_l[bot] : g_h[bot];
   double one   = buy ? g_h[i] : g_l[i];
   s.l0   = zero;
   s.l1   = one;
   s.l50  = zero + LVL_50  * (one - zero);
   s.l618 = zero + LVL_618 * (one - zero);
   s.tp1  = zero + LVL_TP1 * (one - zero);
   s.tp2  = zero + LVL_TP2 * (one - zero);

   s.hasOb = b.hammerIndex >= 0;
   if(s.hasOb)
     {
      int hm = b.hammerIndex;
      s.obTime = g_t[hm];
      if(buy)
        {
         s.obTop    = g_h[hm];
         s.obBottom = MathMin(g_o[hm], g_c[hm]);
        }
      else
        {
         s.obTop    = MathMax(g_o[hm], g_c[hm]);
         s.obBottom = g_l[hm];
        }
     }
   s.hasImb = b.hasImb;
   if(s.hasImb)
     {
      s.imbTop    = buy ? b.imbTop : -b.imbBottom;
      s.imbBottom = buy ? b.imbBottom : -b.imbTop;
     }
   return true;
  }

bool IsComplete(const Setup &s) { return s.hasOb && s.hasImb; }

//+------------------------------------------------------------------+
//| Сетап, который стал полным на последней закрытой свече            |
//+------------------------------------------------------------------+
bool SetupCompletedAt(const int n, Setup &out)
  {
   int last = n - 1;
   for(int j = last; j >= MathMax(0, last - 2); j--)
     {
      Setup s;
      if(!DetectSetup(n, j, s) || !IsComplete(s))
         continue;
      if(j == last)
        {
         out = s;
         return true;
        }
      // уже был полным свечой раньше — его взвели тогда
      Setup prev;
      if(DetectSetup(n - 1, j, prev) && IsComplete(prev))
         continue;
      // пока формировался имбаланс, цена уже сходила к уровню 0 или 1 — пропущен
      bool buy = s.dir == 1;
      bool missed = false;
      for(int k = j + 1; k <= last && !missed; k++)
        {
         if(buy)
            missed = g_l[k] <= s.l0 || g_h[k] >= s.l1;
         else
            missed = g_h[k] >= s.l0 || g_l[k] <= s.l1;
        }
      if(!missed)
        {
         out = s;
         return true;
        }
     }
   return false;
  }

//+------------------------------------------------------------------+
//| Загрузка закрытых свечей                                          |
//+------------------------------------------------------------------+
int LoadClosedBars()
  {
   MqlRates r[];
   ArraySetAsSeries(r, false);
   int got = CopyRates(_Symbol, InpTimeframe, 1, InpHistoryBars, r);
   if(got <= 0)
      return 0;
   ArrayResize(g_o, got);
   ArrayResize(g_h, got);
   ArrayResize(g_l, got);
   ArrayResize(g_c, got);
   ArrayResize(g_t, got);
   for(int k = 0; k < got; k++)
     {
      g_o[k] = r[k].open;
      g_h[k] = r[k].high;
      g_l[k] = r[k].low;
      g_c[k] = r[k].close;
      g_t[k] = r[k].time;
     }
   return got;
  }

//+------------------------------------------------------------------+
//| Утилиты торговли                                                  |
//+------------------------------------------------------------------+
double NormPrice(const double p)
  {
   double ts = SymbolInfoDouble(_Symbol, SYMBOL_TRADE_TICK_SIZE);
   if(ts <= 0)
      return NormalizeDouble(p, _Digits);
   return NormalizeDouble(MathRound(p / ts) * ts, _Digits);
  }

double NormLot(double lot)
  {
   double step = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_STEP);
   double mn   = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_MIN);
   double mx   = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_MAX);
   if(step > 0)
      lot = MathFloor(lot / step + 1e-9) * step;
   lot = MathMin(lot, mx);
   return NormalizeDouble(lot, 8) < mn ? 0.0 : NormalizeDouble(lot, 8);
  }

double CalcLot(const Setup &s)
  {
   if(InpRiskPercent <= 0)
     {
      double lot = NormLot(InpFixedLot);
      return lot > 0 ? lot : SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_MIN);
     }
   double profit = 0;
   ENUM_ORDER_TYPE t = s.dir == 1 ? ORDER_TYPE_BUY : ORDER_TYPE_SELL;
   if(!OrderCalcProfit(t, _Symbol, 1.0, s.l1, s.l0, profit) || profit >= 0)
      return NormLot(InpFixedLot);
   double riskMoney = AccountInfoDouble(ACCOUNT_BALANCE) * InpRiskPercent / 100.0;
   double lot = NormLot(riskMoney / -profit);
   if(lot <= 0)
     {
      PrintFormat("Риск %.2f%% меньше минимального лота — берём минимальный лот", InpRiskPercent);
      lot = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_MIN);
     }
   return lot;
  }

bool IsHedging()
  {
   return (ENUM_ACCOUNT_MARGIN_MODE)AccountInfoInteger(ACCOUNT_MARGIN_MODE) == ACCOUNT_MARGIN_MODE_RETAIL_HEDGING;
  }

bool SelectMyPosition(ulong &ticket)
  {
   for(int k = PositionsTotal() - 1; k >= 0; k--)
     {
      ulong tk = PositionGetTicket(k);
      if(tk == 0)
         continue;
      if(PositionGetString(POSITION_SYMBOL) == _Symbol && (ulong)PositionGetInteger(POSITION_MAGIC) == InpMagic)
        {
         ticket = tk;
         return true;
        }
     }
   return false;
  }

ulong FindMyOrder()
  {
   for(int k = OrdersTotal() - 1; k >= 0; k--)
     {
      ulong tk = OrderGetTicket(k);
      if(tk == 0)
         continue;
      if(OrderGetString(ORDER_SYMBOL) == _Symbol && (ulong)OrderGetInteger(ORDER_MAGIC) == InpMagic)
         return tk;
     }
   return 0;
  }

void DeleteMyOrders()
  {
   for(int k = OrdersTotal() - 1; k >= 0; k--)
     {
      ulong tk = OrderGetTicket(k);
      if(tk == 0)
         continue;
      if(OrderGetString(ORDER_SYMBOL) == _Symbol && (ulong)OrderGetInteger(ORDER_MAGIC) == InpMagic)
         g_trade.OrderDelete(tk);
     }
  }

//+------------------------------------------------------------------+
//| Сохранение состояния позиции (переживает перезапуск терминала)    |
//+------------------------------------------------------------------+
string GvName(const string key) { return StringFormat("BKFQM_%I64u_%s_%s", InpMagic, _Symbol, key); }

void SavePosState()
  {
   if(MQLInfoInteger(MQL_TESTER))
      return;
   GlobalVariableSet(GvName("tp1"), g_posTp1);
   GlobalVariableSet(GvName("be"), g_posBe);
   GlobalVariableSet(GvName("tp2"), g_posTp2);
   GlobalVariableSet(GvName("done"), g_tp1Done ? 1.0 : 0.0);
  }

void ClearPosState()
  {
   g_posActive = false;
   g_tp1Done   = false;
   g_posDir    = 0;
   if(MQLInfoInteger(MQL_TESTER))
      return;
   GlobalVariableDel(GvName("tp1"));
   GlobalVariableDel(GvName("be"));
   GlobalVariableDel(GvName("tp2"));
   GlobalVariableDel(GvName("done"));
  }

void AdoptPosition(const Setup &s)
  {
   g_posActive = true;
   g_posDir    = s.dir;
   g_posTp1    = s.tp1;
   g_posBe     = s.l1;
   g_posTp2    = s.tp2;
   g_tp1Done   = false;
   SavePosState();
  }

//+------------------------------------------------------------------+
//| Вход                                                              |
//+------------------------------------------------------------------+
bool PlacePendingOrder(const Setup &s)
  {
   MqlTick tick;
   if(!SymbolInfoTick(_Symbol, tick))
      return false;
   double minDist = (double)SymbolInfoInteger(_Symbol, SYMBOL_TRADE_STOPS_LEVEL) * _Point;
   double lot = CalcLot(s);
   double price = NormPrice(s.l1), sl = NormPrice(s.l0), tp = NormPrice(s.tp2);
   if(s.dir == 1)
     {
      if(price <= tick.ask + minDist)
         return false;          // слишком близко — сработает вход по рынку при касании
      if(!g_trade.BuyStop(lot, price, _Symbol, sl, tp, ORDER_TIME_GTC, 0, InpComment))
         g_orderFailed = true;
      return !g_orderFailed;
     }
   if(price >= tick.bid - minDist)
      return false;
   if(!g_trade.SellStop(lot, price, _Symbol, sl, tp, ORDER_TIME_GTC, 0, InpComment))
      g_orderFailed = true;
   return !g_orderFailed;
  }

bool MarketEntry(const Setup &s)
  {
   double lot = CalcLot(s);
   double sl = NormPrice(s.l0), tp = NormPrice(s.tp2);
   bool ok = s.dir == 1 ? g_trade.Buy(lot, _Symbol, 0, sl, tp, InpComment)
                        : g_trade.Sell(lot, _Symbol, 0, sl, tp, InpComment);
   if(!ok)
      PrintFormat("Вход по рынку не прошёл: %u %s", g_trade.ResultRetcode(), g_trade.ResultRetcodeDescription());
   return ok;
  }

//+------------------------------------------------------------------+
//| Сопровождение: TP1 → половина + безубыток; после TP1 касание входа |
//+------------------------------------------------------------------+
void ManagePosition(const ulong ticket)
  {
   if(!PositionSelectByTicket(ticket))
      return;
   MqlTick tick;
   if(!SymbolInfoTick(_Symbol, tick))
      return;
   bool   buy = (ENUM_POSITION_TYPE)PositionGetInteger(POSITION_TYPE) == POSITION_TYPE_BUY;
   double vol = PositionGetDouble(POSITION_VOLUME);
   double sl  = PositionGetDouble(POSITION_SL);
   double tp  = PositionGetDouble(POSITION_TP);
   double px  = buy ? tick.bid : tick.ask;     // цена закрытия

   if(!InpPartialAtTP1)
      return;

   if(!g_tp1Done)
     {
      bool hit = buy ? px >= g_posTp1 : px <= g_posTp1;
      if(!hit)
         return;
      double half = NormLot(vol / 2.0);
      double mn   = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_MIN);
      if(half >= mn && vol - half >= mn - 1e-9)
        {
         bool ok;
         if(IsHedging())
            ok = g_trade.PositionClosePartial(ticket, half);
         else
            ok = buy ? g_trade.Sell(half, _Symbol, 0, 0, 0, InpComment + " TP1")
                     : g_trade.Buy(half, _Symbol, 0, 0, 0, InpComment + " TP1");
         if(!ok)
           {
            PrintFormat("Частичное закрытие на TP1 не прошло: %u %s", g_trade.ResultRetcode(), g_trade.ResultRetcodeDescription());
            return;
           }
        }
      else
         Print("Объём нельзя разделить пополам — на TP1 только перенос стопа в безубыток");
      g_tp1Done = true;
      SavePosState();
      if(!PositionSelectByTicket(ticket) && !(SelectMyPosition(ticket) && PositionSelectByTicket(ticket)))
         return;
      sl = PositionGetDouble(POSITION_SL);
      tp = PositionGetDouble(POSITION_TP);
     }

   // после TP1: возврат к цене входа закрывает остаток
   bool atBe = buy ? px <= g_posBe : px >= g_posBe;
   if(atBe)
     {
      g_trade.PositionClose(ticket);
      return;
     }
   double be  = NormPrice(g_posBe);
   double tp2 = NormPrice(g_posTp2);
   bool needMove = buy ? (sl < be - _Point / 2) : (sl == 0 || sl > be + _Point / 2);
   needMove = needMove || (tp2 > 0 && MathAbs(tp - tp2) > _Point / 2);   // неттинг мог сбросить TP
   if(needMove)
     {
      double minDist = (double)SymbolInfoInteger(_Symbol, SYMBOL_TRADE_STOPS_LEVEL) * _Point;
      bool allowed = buy ? be < tick.bid - minDist : be > tick.ask + minDist;
      if(allowed)
         g_trade.PositionModify(ticket, be, tp2 > 0 ? tp2 : tp);
     }
  }

//+------------------------------------------------------------------+
//| Рисование                                                         |
//+------------------------------------------------------------------+
void DrawLevel(const string name, const datetime t1, const datetime t2, const double price, const color clr, const ENUM_LINE_STYLE style, const string text)
  {
   string n = OBJ_PREFIX + name;
   if(ObjectFind(0, n) < 0)
      ObjectCreate(0, n, OBJ_TREND, 0, t1, price, t2, price);
   ObjectSetInteger(0, n, OBJPROP_TIME, 0, t1);
   ObjectSetDouble(0, n, OBJPROP_PRICE, 0, price);
   ObjectSetInteger(0, n, OBJPROP_TIME, 1, t2);
   ObjectSetDouble(0, n, OBJPROP_PRICE, 1, price);
   ObjectSetInteger(0, n, OBJPROP_COLOR, clr);
   ObjectSetInteger(0, n, OBJPROP_STYLE, style);
   ObjectSetInteger(0, n, OBJPROP_RAY_RIGHT, false);
   ObjectSetInteger(0, n, OBJPROP_SELECTABLE, false);
   ObjectSetString(0, n, OBJPROP_TEXT, text);
   ObjectSetString(0, n, OBJPROP_TOOLTIP, StringFormat("%s %s", text, DoubleToString(price, _Digits)));
  }

void DrawZone(const string name, const datetime t1, const datetime t2, const double top, const double bottom, const color clr, const string text)
  {
   string n = OBJ_PREFIX + name;
   if(ObjectFind(0, n) < 0)
      ObjectCreate(0, n, OBJ_RECTANGLE, 0, t1, top, t2, bottom);
   ObjectSetInteger(0, n, OBJPROP_TIME, 0, t1);
   ObjectSetDouble(0, n, OBJPROP_PRICE, 0, top);
   ObjectSetInteger(0, n, OBJPROP_TIME, 1, t2);
   ObjectSetDouble(0, n, OBJPROP_PRICE, 1, bottom);
   ObjectSetInteger(0, n, OBJPROP_COLOR, clr);
   ObjectSetInteger(0, n, OBJPROP_FILL, true);
   ObjectSetInteger(0, n, OBJPROP_BACK, true);
   ObjectSetInteger(0, n, OBJPROP_SELECTABLE, false);
   ObjectSetString(0, n, OBJPROP_TOOLTIP, text);
  }

void DrawSetup(const Setup &s)
  {
   if(!InpDrawLevels)
      return;
   ObjectsDeleteAll(0, OBJ_PREFIX);
   int secs = PeriodSeconds(InpTimeframe);
   datetime t1 = s.zeroTime;
   datetime t2 = s.signalTime + 30 * secs;
   bool buy = s.dir == 1;
   DrawLevel("old", s.oldTime, s.signalTime, s.oldLevel, clrSilver, STYLE_DOT, "QM: сломанный свинг");
   DrawLevel("l0", t1, t2, s.l0, clrRed, STYLE_SOLID, "0 / SL");
   DrawLevel("l50", t1, t2, s.l50, clrGoldenrod, STYLE_DASH, "0.5");
   DrawLevel("l618", t1, t2, s.l618, clrGoldenrod, STYLE_DASH, "0.618");
   DrawLevel("l1", t1, t2, s.l1, buy ? clrDodgerBlue : clrOrangeRed, STYLE_SOLID, "1 / вход");
   DrawLevel("tp1", t1, t2, s.tp1, clrLimeGreen, STYLE_DASH, "1.618 / TP1");
   DrawLevel("tp2", t1, t2, s.tp2, clrLimeGreen, STYLE_SOLID, "2.618 / TP2");
   if(s.hasOb)
      DrawZone("ob", s.obTime, t2, s.obTop, s.obBottom, C'60,60,110', "Order Block (молот)");
   if(s.hasImb)
      DrawZone("imb", s.obTime, t2, s.imbTop, s.imbBottom, C'40,90,70', "Imbalance");
  }

void UpdatePanel()
  {
   if(!InpShowPanel)
      return;
   string txt = "Brokers Killers · Fibo QM (" + EnumToString(InpTimeframe) + ")\n" + g_status;
   if(g_hasPend)
      txt += StringFormat("\nОжидает %s: вход %s, SL %s, TP1 %s, TP2 %s", g_pend.dir == 1 ? "BUY" : "SELL",
                          DoubleToString(g_pend.l1, _Digits), DoubleToString(g_pend.l0, _Digits),
                          DoubleToString(g_pend.tp1, _Digits), DoubleToString(g_pend.tp2, _Digits));
   if(g_posActive)
      txt += StringFormat("\nПозиция %s, TP1 %s%s", g_posDir == 1 ? "BUY" : "SELL",
                          DoubleToString(g_posTp1, _Digits), g_tp1Done ? " — взят, стоп в безубытке" : "");
   Comment(txt);
  }

//+------------------------------------------------------------------+
//| Восстановление после перезапуска                                  |
//+------------------------------------------------------------------+
void RecoverState()
  {
   ulong ticket;
   if(SelectMyPosition(ticket))
     {
      bool buy = (ENUM_POSITION_TYPE)PositionGetInteger(POSITION_TYPE) == POSITION_TYPE_BUY;
      g_posActive = true;
      g_posDir = buy ? 1 : -1;
      if(GlobalVariableCheck(GvName("tp1")))
        {
         g_posTp1  = GlobalVariableGet(GvName("tp1"));
         g_posBe   = GlobalVariableGet(GvName("be"));
         g_posTp2  = GlobalVariableCheck(GvName("tp2")) ? GlobalVariableGet(GvName("tp2")) : PositionGetDouble(POSITION_TP);
         g_tp1Done = GlobalVariableGet(GvName("done")) > 0.5;
        }
      else
        {
         // уровни из SL (=0) и TP (=2.618): d = расстояние 0→1
         double sl = PositionGetDouble(POSITION_SL), tp = PositionGetDouble(POSITION_TP);
         double d = (tp - sl) / LVL_TP2;
         g_posTp1 = sl + LVL_TP1 * d;
         g_posBe  = sl + d;
         g_posTp2 = tp;
         g_tp1Done = false;
        }
      g_status = "Позиция восстановлена";
      return;
     }
   ulong ord = FindMyOrder();
   if(ord > 0 && OrderSelect(ord))
     {
      ENUM_ORDER_TYPE t = (ENUM_ORDER_TYPE)OrderGetInteger(ORDER_TYPE);
      g_pend.dir = (t == ORDER_TYPE_BUY_STOP || t == ORDER_TYPE_BUY_LIMIT) ? 1 : -1;
      g_pend.l1  = OrderGetDouble(ORDER_PRICE_OPEN);
      g_pend.l0  = OrderGetDouble(ORDER_SL);
      double d   = g_pend.l1 - g_pend.l0;
      g_pend.l50  = g_pend.l0 + LVL_50 * d;
      g_pend.l618 = g_pend.l0 + LVL_618 * d;
      g_pend.tp1  = g_pend.l0 + LVL_TP1 * d;
      g_pend.tp2  = g_pend.l0 + LVL_TP2 * d;
      g_pend.hasOb = false;
      g_pend.hasImb = false;
      g_pend.signalTime = 0;
      g_hasPend = true;
      g_status = "Отложенный ордер восстановлен";
     }
  }

//+------------------------------------------------------------------+
int OnInit()
  {
   if(InpSwingStrength < 1 || InpHistoryBars < 50 || InpHammerWindow < 0 || InpMaxOldLevelAge < 1)
     {
      Print("Неверные параметры стратегии");
      return INIT_PARAMETERS_INCORRECT;
     }
   g_trade.SetExpertMagicNumber(InpMagic);
   g_trade.SetDeviationInPoints(InpDeviation);
   g_trade.SetTypeFillingBySymbol(_Symbol);
   g_trade.SetMarginMode();
   // как и в оригинале: стартуем с последней закрытой свечи, историю в сделки не переигрываем
   g_lastBarTime = iTime(_Symbol, InpTimeframe, 0);
   RecoverState();
   UpdatePanel();
   return INIT_SUCCEEDED;
  }

void OnDeinit(const int reason)
  {
   Comment("");
   if(!MQLInfoInteger(MQL_TESTER))
      ObjectsDeleteAll(0, OBJ_PREFIX);
  }

//+------------------------------------------------------------------+
void OnTick()
  {
   MqlTick tick;
   if(!SymbolInfoTick(_Symbol, tick))
      return;

   //--- 1. позиция
   ulong ticket = 0;
   bool hasPos = SelectMyPosition(ticket);
   bool closedThisTick = false;
   if(hasPos)
     {
      if(!g_posActive)
        {
         // исполнился стоп-ордер
         if(g_hasPend)
            AdoptPosition(g_pend);
         else
            RecoverState();
         g_hasPend = false;
         DeleteMyOrders();
         g_status = "Позиция открыта";
        }
      ManagePosition(ticket);
      hasPos = SelectMyPosition(ticket);
      if(!hasPos)
        {
         ClearPosState();
         closedThisTick = true;
         g_status = "Позиция закрыта";
        }
     }
   else if(g_posActive)
     {
      ClearPosState();       // закрылась по SL / TP2 / безубытку
      closedThisTick = true;
      g_status = "Позиция закрыта";
     }

   //--- 2. новая закрытая свеча → поиск сетапа
   datetime barTime = iTime(_Symbol, InpTimeframe, 0);
   if(barTime != 0 && barTime != g_lastBarTime)
     {
      g_lastBarTime = barTime;
      if(!hasPos && !closedThisTick)
        {
         int n = LoadClosedBars();
         Setup s;
         if(n > 0 && SetupCompletedAt(n, s) && s.signalTime != g_lastSignal &&
            ((s.dir == 1 && InpAllowBuy) || (s.dir == -1 && InpAllowSell)))
           {
            g_lastSignal = s.signalTime;
            DeleteMyOrders();             // новый сетап заменяет неисполненный старый
            g_pend = s;
            g_hasPend = true;
            g_orderFailed = false;
            g_status = StringFormat("Сетап %s от %s", s.dir == 1 ? "BUY" : "SELL", TimeToString(s.signalTime));
            PrintFormat("Fibo QM %s: свинг %s, 0=%s, 1=%s, TP1=%s, TP2=%s, OB %s-%s, IMB %s-%s",
                        s.dir == 1 ? "BUY" : "SELL", DoubleToString(s.oldLevel, _Digits),
                        DoubleToString(s.l0, _Digits), DoubleToString(s.l1, _Digits),
                        DoubleToString(s.tp1, _Digits), DoubleToString(s.tp2, _Digits),
                        DoubleToString(s.obBottom, _Digits), DoubleToString(s.obTop, _Digits),
                        DoubleToString(s.imbBottom, _Digits), DoubleToString(s.imbTop, _Digits));
            DrawSetup(s);
           }
        }
     }

   //--- 3. ожидающий сетап: снятие на уровне 0, вход на уровне 1
   if(g_hasPend && !hasPos && !closedThisTick)
     {
      bool buy = g_pend.dir == 1;
      if(buy ? tick.bid <= g_pend.l0 : tick.ask >= g_pend.l0)
        {
         DeleteMyOrders();
         g_hasPend = false;
         g_status = "Сетап снят: цена дошла до уровня 0 раньше входа";
        }
      else
        {
         ulong ord = FindMyOrder();
         bool reached = buy ? tick.ask >= g_pend.l1 : tick.bid <= g_pend.l1;
         if(ord == 0 && reached)
           {
            if(MarketEntry(g_pend))
              {
               AdoptPosition(g_pend);
               g_hasPend = false;
               g_status = "Позиция открыта";
               if(SelectMyPosition(ticket))
                  ManagePosition(ticket);
              }
           }
         else if(ord == 0 && InpUsePendingOrders && !g_orderFailed)
            PlacePendingOrder(g_pend);
        }
     }

   UpdatePanel();
  }
//+------------------------------------------------------------------+
