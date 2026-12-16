import {
  TIER_PROFILES,
  type BusOption,
  type NotPriced,
  type TaxiOption,
  type TaxiQuote,
  type TaxiThenBusOption,
  type TripPlan,
} from '@windscreen/domain';
import { z } from 'zod';
import { MoneyView, toMoneyView } from '../../http/money.ts';

// ---- Requests ------------------------------------------------------------------------------

const LatLngBody = z.strictObject({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

/**
 * Place names come from the client's map search. They are only compared with route place names,
 * never stored or echoed back, and are bounded so they cannot be used to inflate work.
 */
const TripEndBody = z.strictObject({
  position: LatLngBody,
  placeNames: z.array(z.string().trim().min(1).max(80)).max(5).default([]),
});

const OptionsBody = z.strictObject({
  passengers: z.number().int().min(1).max(14).default(1),
  pets: z
    .strictObject({ count: z.number().int().min(1).max(5), inCarrier: z.boolean() })
    .optional(),
  splitBetween: z.number().int().min(2).max(14).optional(),
});

export const SearchBody = z.strictObject({
  origin: TripEndBody,
  destination: TripEndBody,
  departAt: z.iso.datetime({ offset: true }).optional(),
  options: OptionsBody.default({ passengers: 1 }),
});

export const TaxiQuoteBody = z.strictObject({
  pickup: LatLngBody,
  dropoff: LatLngBody,
  options: OptionsBody.default({ passengers: 1 }),
});

export const HourlyQuoteBody = z.strictObject({
  tier: z.enum(['standard', 'xl', 'deluxe']),
  hours: z.number().int().min(1).max(12),
  options: OptionsBody.default({ passengers: 1 }),
});

// ---- Responses -----------------------------------------------------------------------------

const LatLngView = z.object({ lat: z.number(), lng: z.number() });

const FareLineView = z.object({ kind: z.string(), label: z.string(), amount: MoneyView });

const QuoteView = z.object({
  lines: z.array(FareLineView),
  total: MoneyView,
  commission: MoneyView,
  driverReceives: MoneyView,
  shares: z.array(MoneyView),
});

const NotPricedView = z.object({
  reason: z.literal('PRICING_NOT_CONFIGURED'),
  missing: z.array(z.string()),
});

const BusOptionView = z.object({
  kind: z.literal('bus'),
  routeCode: z.string(),
  routeName: z.string(),
  zone: z.object({
    id: z.string(),
    name: z.string(),
    stickerColour: z.string(),
    colourHex: z.string(),
  }),
  confidence: z.enum(['on-route', 'off-route', 'by-place-name']),
  board: z.object({
    point: LatLngView.nullable(),
    walkMeters: z.number().nullable(),
    placeName: z.string().nullable(),
  }),
  alight: z.object({
    point: LatLngView.nullable(),
    walkMeters: z.number().nullable(),
    placeName: z.string().nullable(),
  }),
  fare: z.object({
    base: MoneyView,
    surcharge: MoneyView,
    total: MoneyView,
    isEstimate: z.boolean(),
  }),
});

export const TaxiOptionView = z.object({
  kind: z.literal('taxi'),
  tier: z.enum(['standard', 'xl', 'deluxe']),
  label: z.string(),
  passengerSeats: z.number(),
  distanceMeters: z.number(),
  durationSeconds: z.number(),
  estimateSource: z.enum(['road-routing', 'straight-line']),
  quote: QuoteView.nullable(),
  notPriced: NotPricedView.nullable(),
});

const TaxiThenBusView = z.object({
  kind: z.literal('taxi-then-bus'),
  terminal: z.object({ id: z.string(), name: z.string(), position: LatLngView }),
  taxi: TaxiOptionView,
  bus: BusOptionView,
  total: MoneyView.nullable(),
});

export const TripPlanView = z.object({
  bus: z.array(BusOptionView),
  taxi: z.array(TaxiOptionView),
  taxiThenBus: z.array(TaxiThenBusView),
});

export const HourlyQuoteView = z.object({
  quote: QuoteView.nullable(),
  notPriced: NotPricedView.nullable(),
});

// ---- Presenters ----------------------------------------------------------------------------

export const toQuoteView = (quote: TaxiQuote): z.infer<typeof QuoteView> => ({
  lines: quote.lines.map((line) => ({
    kind: line.kind,
    label: line.label,
    amount: toMoneyView(line.amount),
  })),
  total: toMoneyView(quote.total),
  commission: toMoneyView(quote.commission),
  driverReceives: toMoneyView(quote.driverReceives),
  shares: quote.shares.map(toMoneyView),
});

const toNotPricedView = (notPriced: NotPriced | null): z.infer<typeof NotPricedView> | null =>
  notPriced === null ? null : { reason: notPriced.reason, missing: [...notPriced.missing] };

function toBusView(option: BusOption): z.infer<typeof BusOptionView> {
  const { match, fare } = option;
  return {
    kind: 'bus',
    routeCode: match.route.code,
    routeName: match.route.longName,
    zone: {
      id: match.zone.id,
      name: match.zone.name,
      stickerColour: match.zone.stickerColour,
      colourHex: match.zone.colourHex,
    },
    confidence: match.confidence,
    board: { ...match.board },
    alight: { ...match.alight },
    fare: {
      base: toMoneyView(fare.baseFare),
      surcharge: toMoneyView(fare.surcharge),
      total: toMoneyView(fare.total),
      isEstimate: fare.isEstimate,
    },
  };
}

export function toTaxiView(option: TaxiOption): z.infer<typeof TaxiOptionView> {
  const profile = TIER_PROFILES[option.tier];
  return {
    kind: 'taxi',
    tier: option.tier,
    label: profile.label,
    passengerSeats: profile.passengerSeats,
    distanceMeters: option.travel.distanceMeters,
    durationSeconds: option.travel.durationSeconds,
    estimateSource: option.travel.source,
    quote: option.quote === null ? null : toQuoteView(option.quote),
    notPriced: toNotPricedView(option.notPriced),
  };
}

function toTaxiThenBusView(option: TaxiThenBusOption): z.infer<typeof TaxiThenBusView> {
  return {
    kind: 'taxi-then-bus',
    terminal: { id: option.taxiTo.id, name: option.taxiTo.name, position: option.taxiTo.position },
    taxi: toTaxiView(option.taxi),
    bus: toBusView(option.bus),
    total: option.total === null ? null : toMoneyView(option.total),
  };
}

export const toTripPlanView = (plan: TripPlan): z.infer<typeof TripPlanView> => ({
  bus: plan.bus.map(toBusView),
  taxi: plan.taxi.map(toTaxiView),
  taxiThenBus: plan.taxiThenBus.map(toTaxiThenBusView),
});

export { toNotPricedView };
