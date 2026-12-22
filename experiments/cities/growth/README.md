# A Town Grows (3D)

From an inn at a crossing to a city, by auction.

## The idea

Imagine that every year every plot beside a road is put up for sale.

- **Homes** bid for being near jobs, parks and water, and less where it is loud.
- **Business** bids for being near people, on busy roads, and among other business.

Whoever bids more gets it. That is the theory of **bid rent**, and it explains the rings of a town:
near the middle business outbids homes, further out it does not. It explains towers too. The next
floor up costs more than the last; where land is worth much, it pays all the same.

Nearness is measured **along the roads**, and everybody drives to work. Busy roads are widened,
which makes places along them nearer, and draw business, which brings more traffic.

## How it works

[`town.ts`](town.ts), a grid of 44 × 44 plots, one `grow` a year:

1. **Reach**: jobs and people are spread along the roads, a share lost at every plot.
2. **Traffic**: from each home down the slope towards jobs. Cars add up like water in streams.
3. **Bids** for every plot by a road.
4. **Building**: the best plots first, as many as are wanted that year.
5. **Roads**: when land by a road runs short, the best of 160 possible extensions is built, a bridge
   or a low house in the way counting against it.

## Parameters and controls

| | |
|---|---|
| Buildings wanted a year | How fast people come |
| Cost of distance | |
| How much noise puts people off, How much people like parks and water | |
| Highest allowed | A building rule |
| Show | Buildings, traffic, or the price of land |
| Shift-click, Brush | Park, road, water, or clear a plot |

## What to look for

After 150 years, two towns each:

| | People | Jobs | Highest | Way to work (plots) |
|---|---:|---:|---:|---:|
| As it comes | 12,900 and 9,400 | 8,200 and 5,900 | 10 floors | 3.0 and 3.3 |
| Distance is cheap (4%) | 13,700 and 14,100 | 12,100 and 11,300 | 11 | **6.0 and 5.6** |
| Distance is dear (28%) | **500 and 700** | 250 and 320 | 5 | 2.1 |
| Nothing over four floors | 13,200 and 12,000 | 8,600 and 7,700 | 5 | 3.4 |

- **Where distance is dear it stays a village.** Too few jobs are within reach of any new plot to make
  it worth building on.
- **Cheap distance**: more people, and ways to work twice as long.
- **A building limit** hardly lowers the number of people; the town spreads instead.
- **A bridge** makes a second town of the other bank.
- **Plant a park** in the middle and homes come up round it.

## Limits

- Nobody owns anything, nothing is inherited or protected, and houses change hands without a fight.
- One kind of people, one kind of business. Nobody is pushed out, because nobody is poorer.

## References

- William Alonso, *Location and Land Use* (1964).
- Johann Heinrich von Thünen, *Der isolierte Staat* (1826): the first bid rent, for fields round a town.
- Juval Portugali, *Self-Organization and the City* (2000).
