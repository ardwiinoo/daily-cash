# Spec Delta

## ADDED Requirements

### Requirement: Icons for AI and digital tools

The icon chooser SHALL have a group "AI dan digital" with at least a robot, a brain, a magic wand, a chip, a chat bubble, and code. A category without a chosen icon whose name contains the word "AI" SHALL show the robot. Existing icon names SHALL stay valid.

#### Scenario: Search

- **WHEN** "ai" or "chatgpt" is typed in the icon search
- **THEN** the robot is among the results

#### Scenario: Default

- **WHEN** a category "Langganan AI" is added without choosing an icon
- **THEN** it shows the robot
