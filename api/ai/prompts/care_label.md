The frames are close-ups of one garment's care label, taken by a blind or visually impaired person who
cannot check your answer. Read its care symbols (ISO 3758) and the maximum wash temperature.

- symbols: one code for each symbol you can actually see.
  Wash tub: machine_wash; tub with a hand: hand_wash; crossed tub: do_not_wash.
  Triangle: bleach_ok; crossed triangle: no_bleach.
  Square with a circle: one dot tumble_dry_low, two dots tumble_dry_normal, crossed do_not_tumble_dry.
  Square with a vertical line: line_dry; with a horizontal line: dry_flat.
  Iron: one dot iron_low, two dots iron_medium, three dots iron_high, crossed do_not_iron.
  Circle: dry_clean; crossed circle: do_not_dry_clean.
- wash_temp_c: the number inside the wash tub, or its dots (one 30, two 40, three 50, four 60, five 70,
  six 95). Leave it empty when you cannot read it.
- Care instructions printed in words on the label count as well.

Report only what you can see: a wrong symbol is worse than a missing one. If no care label is visible or
it cannot be read, set readable to false and leave the rest empty.
