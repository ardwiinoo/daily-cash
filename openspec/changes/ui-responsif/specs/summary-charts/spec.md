# Spec Delta

## MODIFIED Requirements

### Requirement: A category keeps its color
A category's color in the ring SHALL be the color chosen for the category, or its default color, and SHALL NOT depend on its rank, so it stays the same when the month or the order changes. When a chosen color is shared by two categories, both SHALL keep it, and slices SHALL stay distinguishable by their outline, their place in the list, and the category's icon in the list. Default colors SHALL avoid colors already used in the same ring while free ones exist. "Lainnya gabungan" SHALL always have its own look.

#### Scenario: Rank changes
- **WHEN** Makan is the largest category in December and the second largest in November
- **THEN** Makan has the same color in both months

#### Scenario: Two categories with the same chosen color
- **WHEN** the person chose "Persik" for both Makan and Kopi
- **THEN** both slices are Persik, separated by an outline, and selecting one marks only that slice and its row

#### Scenario: Two categories with the same preferred color
- **WHEN** two categories without a chosen color would get the same color in one ring
- **THEN** the later one in the category list gets the next free color
