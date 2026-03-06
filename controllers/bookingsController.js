const createBooking = async (req, res) => {
  try {

    const { leadId, bookingDate, bookingTime, location, notes } = req.body;

    await query(
      `INSERT INTO bookings 
       (lead_id, user_id, booking_date, booking_time, location, notes)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [
        leadId,
        req.user.id,
        bookingDate,
        bookingTime,
        location,
        notes
      ]
    );

    await query(
      `UPDATE leads SET status='BOOKED' WHERE id=$1`,
      [leadId]
    );

    res.json({ success:true });

  } catch(error){
    res.status(500).json({ success:false });
  }
};
