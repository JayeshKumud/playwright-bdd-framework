@windows @grid @PriceSuite
Feature: Data grid on three pages
  The grid steps work on the grid of the current window, so the same steps serve every page. Columns are named by
  their header text and values are written exactly as shown. Needs the real application: skipped unless
  REAL_APP=true. The column names and values below are examples: replace them with the real ones.

  # Replace the @PRGBATR- ids with the real Jira test case ids.

  @PRGBATR-1016
  Scenario: Home page grid - read values
    Then the grid is loaded
    And the grid column "Name" shows
      | COE |
      | NBE |
    And in the grid rows matching, "Role" is "Admin"
      | Name | COE |

  @PRGBATR-1017
  Scenario: Price Booking grid - select rows
    When I open the Price Booking window
    Then the grid is loaded
    When I check the grid rows matching
      | Booking | Booking A |
    Then the grid rows matching are checked
      | Booking | Booking A |
    When I uncheck the grid rows matching
      | Booking | Booking A |
    Then the grid rows matching are not checked
      | Booking | Booking A |

  @PRGBATR-1018
  Scenario: Customer grid - search, pick a column's checkbox, open a cell
    When I open the Price Booking window
    And I open the Customer window
    Then the grid is loaded
    And the grid column "Customer" contains "Ada Lovelace"
    And the grid column "Customer" does not contain "Nobody"
    When I check "Select" in the grid rows matching
      | Customer | Ada Lovelace |
    And I click "Email" in the grid rows matching
      | Customer | Ada Lovelace |
    And I click the "button" in column "Actions" of the grid rows matching
      | Customer | Ada Lovelace |
    When I check the grid rows matching
      | Customer | Ada Lovelace    |
      | Email    | ada@example.com |
    Then the grid rows matching are checked
      | Customer | Ada Lovelace    |
      | Email    | ada@example.com |
    When I click the "link" in column "Customer" of the grid rows matching
      | Customer | Ada Lovelace    |
      | Email    | ada@example.com |

  @PRGBATR-1019
  Scenario: Price Booking grid - columns shown and resized
    When I open the Price Booking window
    Then the grid columns are shown
      | Booking |
      | Price   |
      | Status  |
    When I resize the grid column "Price" by 20 pixels
    And I resize the grid column "Price" by -10 pixels

  @PRGBATR-1020
  Scenario: Price Booking grid - sorting
    When I open the Price Booking window
    # Each column sorted ascending, then descending, and its values checked. The second row says how values compare:
    # number, date, text, natural (codes like A1:21), or auto. Created is an example date column: use a real one.
    Then the grid columns sort ascending and descending
      | Price  | Created | Status | Booking |
      | number | date    | text   | natural |
    # Sorts one column and checks the order of its values
    Then the grid column "Price" sorts descending
    # Sorts several columns one way, each checked; kinds are worked out from the values
    Then the grid columns sort descending
      | Price | Status | Booking |
