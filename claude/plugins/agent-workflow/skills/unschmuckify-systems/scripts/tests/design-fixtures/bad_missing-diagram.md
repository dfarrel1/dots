# Ride booking

Booking handles 20 requests a second at peak.

## Requirements

- Riders book a ride.
- Drivers accept a ride.
- Riders pay.
- Riders and drivers get updates.
- Admins see bookings.

## Design

The web app calls the BookingService. The BookingService asks the DriverService for nearby drivers and the
PricingService for a price. When a driver accepts, the PaymentService charges the rider. We use one
Postgres database for all four.
