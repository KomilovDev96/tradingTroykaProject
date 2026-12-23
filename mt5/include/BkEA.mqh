//+------------------------------------------------------------------+
//| BkEA.mqh — общий «корпус» советника. Советник определяет:         |
//|   bool BkStrategyInit();   настройки стратегии, проверки          |
//|   void BkStrategyTick();   поиск сигнала и вход (BkOpen)          |
//+------------------------------------------------------------------+
#ifndef BK_EA_MQH
#define BK_EA_MQH

#include "BkChart.mqh"

bool BkStrategyInit();
void BkStrategyTick();
#ifdef BK_ON_CLOSE_ALL
void BkStrategyCloseAll();   // забыть отложенный вход
#endif

void BkRefresh()
  {
   BkPanelPoll();
   if(g_bkCloseRequested)
     {
      g_bkCloseRequested = false;
      BkCloseAll();
#ifdef BK_ON_CLOSE_ALL
      BkStrategyCloseAll();
#endif
      g_bkStatus = "Все позиции робота закрыты";
     }
   BkChartDraw();
   BkPanelDraw(BkPositions(), BkProfit());
  }

int OnInit()
  {
   BkDetectOffset();
   g_bkUnit = InpUnit > 0.0 ? InpUnit : BkAutoUnit();
#ifdef BK_NO_UNIT
   if(g_bkUnit <= 0.0) g_bkUnit = 1.0;   // стратегия не считает в «пунктах золота»
#endif
   if(g_bkUnit <= 0.0)
     {
      Alert(BK_NAME, ": символ ", _Symbol, " незнаком. Задайте параметр InpUnit (цена «одного пункта золота»).");
      return INIT_PARAMETERS_INCORRECT;
     }
   BkTradeInit();
   BkChartInit();
   BkSettingsInit();
   g_bkTitle = BK_NAME;
   g_bkStatus = "Жду сигнал";
   if(!BkStrategyInit()) return INIT_FAILED;
   EventSetTimer(1);
   BkRefresh();
   return INIT_SUCCEEDED;
  }

void OnDeinit(const int reason)
  {
   EventKillTimer();
   BkPanelDelete();
   if(MQLInfoInteger(MQL_TESTER)) return;   // после теста с визуализацией рисунок должен остаться на графике
   BkClearLevels();
   BkChartDelete();
  }

void OnTick()
  {
   BkManage();
   BkStrategyTick();
   // в тестере без визуализации панель не нужна и только замедляет
   if(!MQLInfoInteger(MQL_TESTER) || MQLInfoInteger(MQL_VISUAL_MODE)) BkRefresh();
  }

void OnTimer()
  {
   static int seconds = 0;
   if(++seconds % 600 == 0) BkDetectOffset();   // брокер мог перейти на летнее или зимнее время
   BkRefresh();
  }

void OnChartEvent(const int id, const long &lparam, const double &dparam, const string &sparam)
  {
   if(BkPanelEvent(id, sparam)) BkRefresh();
  }

#endif
